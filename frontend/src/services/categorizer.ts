import { getAllCategories, parseTriggers } from './database';

type CategorizeResult = {
  category: string;
  title: string;
  extracted_action: string | null;
  reminder_datetime: string | null;
};

/**
 * Categorize a transcript using local keyword matching against trigger words.
 * No LLM needed — fully offline and free.
 */
export async function categorizeTranscript(transcript: string): Promise<CategorizeResult> {
  const categories = await getAllCategories();
  const lower = transcript.toLowerCase();
  const words = lower.split(/\s+/);

  // Score each category by counting trigger matches
  let bestCategory = '';
  let bestScore = 0;
  let defaultCategory = 'Ideas / Brainstorm';

  for (const cat of categories) {
    const triggers = parseTriggers(cat.triggers);
    let score = 0;

    for (const trigger of triggers) {
      const triggerLower = trigger.toLowerCase();
      // Multi-word triggers: check if substring exists
      if (triggerLower.includes(' ')) {
        if (lower.includes(triggerLower)) score += 2; // Bonus for multi-word match
      } else {
        // Single word: check word boundary match
        if (words.includes(triggerLower)) score += 1;
        // Also check partial match for longer words
        else if (lower.includes(triggerLower) && triggerLower.length > 3) score += 0.5;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat.name;
    }

    // Track last category as default fallback
    defaultCategory = cat.name;
  }

  const category = bestScore > 0 ? bestCategory : defaultCategory;

  // Generate title: first meaningful phrase (3-5 words)
  const title = generateTitle(transcript);

  // Extract action item
  const extracted_action = extractAction(transcript);

  // Extract reminder datetime if category is Reminders
  const reminder_datetime = category === 'Reminders' ? extractReminderDate(transcript) : null;

  return { category, title, extracted_action, reminder_datetime };
}

/**
 * Generate a short title from the transcript (3-5 words).
 */
function generateTitle(transcript: string): string {
  // Remove filler words and get key content
  const fillers = new Set(['um', 'uh', 'like', 'so', 'well', 'you know', 'i mean', 'actually', 'basically', 'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'shall', 'can', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'it', 'this', 'that', 'and', 'or', 'but', 'not', 'no', 'if', 'then', 'than', 'when', 'what', 'which', 'who', 'how', 'all', 'each', 'every', 'both', 'few', 'more', 'most', 'other', 'some', 'such']);

  const words = transcript.split(/\s+/).filter(w => w.length > 0);

  // Get first 5 meaningful words
  const meaningful = words.filter(w => !fillers.has(w.toLowerCase().replace(/[^a-z]/g, '')));
  const titleWords = meaningful.slice(0, 5);

  if (titleWords.length === 0) {
    return words.slice(0, 4).join(' ');
  }

  // Capitalize first letter
  const title = titleWords.join(' ');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/**
 * Extract action items from transcript.
 */
function extractAction(transcript: string): string | null {
  const lower = transcript.toLowerCase();

  // Patterns that indicate action items
  const actionPatterns = [
    /(?:i need to|i have to|i must|i should|need to|have to|gotta|gonna|going to|want to|plan to|make sure to|don't forget to|remember to)\s+(.+?)(?:\.|$)/i,
    /(?:todo|to-do|action item|task)[:;]?\s*(.+?)(?:\.|$)/i,
    /(?:call|email|text|message|send|buy|get|pick up|schedule|book|prepare|submit|complete|finish|fix)\s+(.+?)(?:\.|$)/i,
  ];

  for (const pattern of actionPatterns) {
    const match = transcript.match(pattern);
    if (match && match[1]) {
      const action = match[1].trim();
      if (action.length > 5 && action.length < 200) {
        return action.charAt(0).toUpperCase() + action.slice(1);
      }
    }
  }

  return null;
}

/**
 * Extract reminder date/time from transcript.
 * Returns ISO string in IST or null.
 */
function extractReminderDate(transcript: string): string | null {
  const lower = transcript.toLowerCase();
  const now = new Date();

  // Day names
  const days: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
    thursday: 4, friday: 5, saturday: 6,
  };

  // Time extraction
  let hours = 9; // default 9 AM
  let minutes = 0;
  let foundTime = false;

  // Match patterns like "2pm", "2:30 pm", "14:00", "2 o'clock"
  const timeMatch = lower.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/);
  if (timeMatch) {
    hours = parseInt(timeMatch[1]);
    minutes = timeMatch[2] ? parseInt(timeMatch[2]) : 0;
    const meridiem = timeMatch[3]?.replace(/\./g, '');
    if (meridiem === 'pm' && hours < 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
    if (!meridiem && hours <= 12 && hours >= 1 && hours < 7) hours += 12; // Assume PM for 1-6
    foundTime = true;
  }

  let targetDate = new Date(now);

  // Check for relative dates
  if (lower.includes('tomorrow')) {
    targetDate.setDate(now.getDate() + 1);
  } else if (lower.includes('today') || lower.includes('tonight')) {
    // Use today
  } else if (lower.includes('next week')) {
    targetDate.setDate(now.getDate() + 7);
  } else if (lower.includes('day after tomorrow')) {
    targetDate.setDate(now.getDate() + 2);
  } else {
    // Check for day names
    for (const [dayName, dayNum] of Object.entries(days)) {
      if (lower.includes(dayName)) {
        const currentDay = now.getDay();
        let daysUntil = dayNum - currentDay;
        if (daysUntil <= 0) daysUntil += 7;
        targetDate.setDate(now.getDate() + daysUntil);
        break;
      }
    }
  }

  // Set time
  targetDate.setHours(hours, minutes, 0, 0);

  // If the date is in the past and no specific date was mentioned, move to tomorrow
  if (targetDate <= now && !lower.includes('today')) {
    targetDate.setDate(targetDate.getDate() + 1);
  }

  // Format as ISO with IST offset
  const year = targetDate.getFullYear();
  const month = String(targetDate.getMonth() + 1).padStart(2, '0');
  const day = String(targetDate.getDate()).padStart(2, '0');
  const h = String(hours).padStart(2, '0');
  const m = String(minutes).padStart(2, '0');

  return `${year}-${month}-${day}T${h}:${m}:00+05:30`;
}
