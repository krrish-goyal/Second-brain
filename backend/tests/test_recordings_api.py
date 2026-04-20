"""
Backend API tests for Second Brain voice recording app
Tests: GET endpoints, DELETE endpoint, category filtering, stats
"""
import pytest
import requests
import os

# Use public URL for testing
BASE_URL = "https://mind-log.preview.emergentagent.com"

class TestHealthCheck:
    """Test API health check endpoint"""
    
    def test_root_endpoint(self):
        """Test GET /api/ returns proper response"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        assert data["message"] == "Second Brain API"
        print("✓ Root endpoint working")


class TestRecordingsEndpoints:
    """Test recordings CRUD endpoints"""
    
    def test_get_all_recordings(self):
        """Test GET /api/recordings returns list of recordings"""
        response = requests.get(f"{BASE_URL}/api/recordings")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        assert len(data) >= 5, f"Expected at least 5 seeded recordings, got {len(data)}"
        
        # Verify structure of first recording
        if len(data) > 0:
            recording = data[0]
            assert "id" in recording
            assert "category" in recording
            assert "title" in recording
            assert "transcript" in recording
            assert "created_at" in recording
            assert "duration_seconds" in recording
        
        print(f"✓ GET /api/recordings returned {len(data)} recordings")
    
    def test_get_recordings_filtered_todos(self):
        """Test GET /api/recordings?category=To-Dos returns filtered results"""
        response = requests.get(f"{BASE_URL}/api/recordings?category=To-Dos")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        
        # Verify all returned recordings are To-Dos
        for recording in data:
            assert recording["category"] == "To-Dos"
        
        print(f"✓ GET /api/recordings?category=To-Dos returned {len(data)} To-Dos recordings")
    
    def test_get_recordings_filtered_hopper(self):
        """Test GET /api/recordings?category=Hopper returns filtered results"""
        response = requests.get(f"{BASE_URL}/api/recordings?category=Hopper")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        
        # Verify all returned recordings are Hopper
        for recording in data:
            assert recording["category"] == "Hopper"
        
        print(f"✓ GET /api/recordings?category=Hopper returned {len(data)} Hopper recordings")
    
    def test_get_single_recording(self):
        """Test GET /api/recordings/{id} returns single recording detail"""
        # First get list to get an ID
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        assert list_response.status_code == 200
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found to test single GET"
        
        # Get first recording's ID
        recording_id = recordings[0]["id"]
        
        # Test single GET
        response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert response.status_code == 200
        data = response.json()
        
        # Verify structure
        assert data["id"] == recording_id
        assert "category" in data
        assert "title" in data
        assert "transcript" in data
        assert "created_at" in data
        
        print(f"✓ GET /api/recordings/{recording_id} returned recording details")
    
    def test_get_nonexistent_recording(self):
        """Test GET /api/recordings/{id} with invalid ID returns 404"""
        response = requests.get(f"{BASE_URL}/api/recordings/nonexistent-id-12345")
        assert response.status_code == 404
        print("✓ GET /api/recordings/{invalid_id} correctly returns 404")
    
    def test_delete_recording(self):
        """Test DELETE /api/recordings/{id} deletes a recording"""
        # First get list to get an ID
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        assert list_response.status_code == 200
        recordings = list_response.json()
        initial_count = len(recordings)
        assert initial_count > 0, "No recordings found to test delete"
        
        # Get last recording's ID (to avoid deleting important test data)
        recording_id = recordings[-1]["id"]
        
        # Delete the recording
        delete_response = requests.delete(f"{BASE_URL}/api/recordings/{recording_id}")
        assert delete_response.status_code == 200
        delete_data = delete_response.json()
        assert "message" in delete_data
        
        # Verify it's deleted by trying to GET it
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 404
        
        # Verify count decreased
        list_response_after = requests.get(f"{BASE_URL}/api/recordings")
        recordings_after = list_response_after.json()
        assert len(recordings_after) == initial_count - 1
        
        print(f"✓ DELETE /api/recordings/{recording_id} successfully deleted recording")
    
    def test_delete_nonexistent_recording(self):
        """Test DELETE /api/recordings/{id} with invalid ID returns 404"""
        response = requests.delete(f"{BASE_URL}/api/recordings/nonexistent-id-12345")
        assert response.status_code == 404
        print("✓ DELETE /api/recordings/{invalid_id} correctly returns 404")


class TestCategoryStats:
    """Test category statistics endpoint"""
    
    def test_get_category_stats(self):
        """Test GET /api/categories/stats returns category counts"""
        response = requests.get(f"{BASE_URL}/api/categories/stats")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        
        # Verify structure
        for stat in data:
            assert "category" in stat
            assert "count" in stat
            assert isinstance(stat["count"], int)
            assert stat["count"] > 0
        
        print(f"✓ GET /api/categories/stats returned stats for {len(data)} categories")


class TestCategoryTriggers:
    """Test category triggers endpoint (new feature)"""
    
    def test_get_category_triggers(self):
        """Test GET /api/categories/triggers returns all trigger keywords"""
        response = requests.get(f"{BASE_URL}/api/categories/triggers")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, dict)
        
        # Verify all 5 expected categories are present
        expected_categories = ["Hopper", "Vinayak Screens", "To-Dos", "Reminders", "Ideas / Brainstorm"]
        for category in expected_categories:
            assert category in data, f"Expected category '{category}' not found in triggers"
            assert isinstance(data[category], list), f"Category '{category}' should have a list of triggers"
            assert len(data[category]) > 0, f"Category '{category}' should have at least one trigger"
        
        # Verify "The Vault" is NOT present
        assert "The Vault" not in data, "The Vault category should be removed"
        
        # Verify exactly 5 categories (no more, no less)
        assert len(data) == 5, f"Expected exactly 5 categories, got {len(data)}"
        
        print(f"✓ GET /api/categories/triggers returned 5 categories with triggers")
        print(f"  Categories: {', '.join(data.keys())}")
        for cat, triggers in data.items():
            print(f"  {cat}: {len(triggers)} triggers")
    
    def test_the_vault_category_removed(self):
        """Test that The Vault category returns empty results"""
        response = requests.get(f"{BASE_URL}/api/recordings?category=The Vault")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        # Should return empty list since The Vault category is removed
        assert len(data) == 0, f"Expected 0 recordings for 'The Vault', got {len(data)}"
        print("✓ GET /api/recordings?category=The Vault correctly returns empty list")


class TestGoogleCalendarOAuth:
    """Test Google Calendar OAuth endpoints (iteration 3)"""
    
    def test_calendar_status_not_connected(self):
        """Test GET /api/oauth/calendar/status returns {connected: false} when not connected"""
        response = requests.get(f"{BASE_URL}/api/oauth/calendar/status")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, dict)
        assert "connected" in data
        # Note: This may be true if calendar was connected in previous tests
        # We're just verifying the endpoint works and returns proper structure
        assert isinstance(data["connected"], bool)
        
        if data["connected"]:
            assert "email" in data
            assert "name" in data
            print(f"✓ GET /api/oauth/calendar/status returned connected=true (email: {data.get('email')})")
        else:
            print("✓ GET /api/oauth/calendar/status returned connected=false")
    
    def test_calendar_login_returns_auth_url(self):
        """Test GET /api/oauth/calendar/login returns authorization_url"""
        response = requests.get(f"{BASE_URL}/api/oauth/calendar/login")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, dict)
        assert "authorization_url" in data
        
        # Verify it's a valid Google OAuth URL
        auth_url = data["authorization_url"]
        assert auth_url.startswith("https://accounts.google.com/o/oauth2/auth")
        assert "client_id" in auth_url
        assert "redirect_uri" in auth_url
        assert "scope" in auth_url
        assert "calendar" in auth_url.lower()
        
        print(f"✓ GET /api/oauth/calendar/login returned valid Google OAuth URL")
        print(f"  URL starts with: {auth_url[:60]}...")


class TestRecordingsWithCalendarFields:
    """Test recordings endpoints return new calendar-related fields"""
    
    def test_recordings_have_calendar_fields(self):
        """Test GET /api/recordings returns recordings with reminder_datetime and calendar_event_id fields"""
        response = requests.get(f"{BASE_URL}/api/recordings")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        assert len(data) > 0, "Expected at least one recording"
        
        # Check that all recordings have the new fields (even if null)
        for recording in data:
            assert "reminder_datetime" in recording, "reminder_datetime field missing"
            assert "calendar_event_id" in recording, "calendar_event_id field missing"
            
            # If it's a Reminders category, check if reminder_datetime is set
            if recording["category"] == "Reminders":
                # May or may not have reminder_datetime depending on LLM extraction
                if recording["reminder_datetime"]:
                    print(f"  Found Reminder with datetime: {recording['reminder_datetime']}")
        
        print(f"✓ GET /api/recordings returned {len(data)} recordings with calendar fields")
    
    def test_recordings_filtered_still_works(self):
        """Test GET /api/recordings with category filter still works with new fields"""
        response = requests.get(f"{BASE_URL}/api/recordings?category=Reminders")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        
        # Verify all returned recordings are Reminders
        for recording in data:
            assert recording["category"] == "Reminders"
            assert "reminder_datetime" in recording
            assert "calendar_event_id" in recording
        
        print(f"✓ GET /api/recordings?category=Reminders returned {len(data)} recordings with calendar fields")
    
    def test_single_recording_has_calendar_fields(self):
        """Test GET /api/recordings/{id} returns recording with calendar fields"""
        # First get list to get an ID
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        assert list_response.status_code == 200
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        # Get first recording's ID
        recording_id = recordings[0]["id"]
        
        # Test single GET
        response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert response.status_code == 200
        data = response.json()
        
        # Verify new fields are present
        assert "reminder_datetime" in data
        assert "calendar_event_id" in data
        
        print(f"✓ GET /api/recordings/{recording_id} returned recording with calendar fields")


class TestEditRecordingsAndLinks:
    """Test PUT /api/recordings/{id} endpoint and links field (iteration 4)"""
    
    def test_recordings_have_links_field(self):
        """Test GET /api/recordings returns recordings with links field"""
        response = requests.get(f"{BASE_URL}/api/recordings")
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        assert len(data) > 0, "Expected at least one recording"
        
        # Check that all recordings have the links field (even if empty array)
        for recording in data:
            assert "links" in recording, "links field missing"
            assert isinstance(recording["links"], list), "links should be an array"
        
        print(f"✓ GET /api/recordings returned {len(data)} recordings with links field")
    
    def test_single_recording_has_links_field(self):
        """Test GET /api/recordings/{id} returns recording with links field"""
        # First get list to get an ID
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        assert list_response.status_code == 200
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        # Get first recording's ID
        recording_id = recordings[0]["id"]
        
        # Test single GET
        response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert response.status_code == 200
        data = response.json()
        
        # Verify links field is present
        assert "links" in data
        assert isinstance(data["links"], list)
        
        print(f"✓ GET /api/recordings/{recording_id} returned recording with links field")
    
    def test_update_recording_title(self):
        """Test PUT /api/recordings/{id} updates title"""
        # Get a recording to update
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_title = recordings[0]["title"]
        
        # Update title
        new_title = "TEST_Updated Title for Testing"
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"title": new_title}
        )
        assert update_response.status_code == 200
        updated = update_response.json()
        assert updated["title"] == new_title
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert persisted["title"] == new_title
        
        # Restore original title
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"title": original_title}
        )
        
        print(f"✓ PUT /api/recordings/{recording_id} successfully updated title")
    
    def test_update_recording_transcript(self):
        """Test PUT /api/recordings/{id} updates transcript"""
        # Get a recording to update
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_transcript = recordings[0]["transcript"]
        
        # Update transcript
        new_transcript = "TEST_This is an updated transcript for testing purposes."
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"transcript": new_transcript}
        )
        assert update_response.status_code == 200
        updated = update_response.json()
        assert updated["transcript"] == new_transcript
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert persisted["transcript"] == new_transcript
        
        # Restore original transcript
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"transcript": original_transcript}
        )
        
        print(f"✓ PUT /api/recordings/{recording_id} successfully updated transcript")
    
    def test_update_recording_action(self):
        """Test PUT /api/recordings/{id} updates extracted_action"""
        # Get a recording to update
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_action = recordings[0].get("extracted_action")
        
        # Update action
        new_action = "TEST_Call the dentist tomorrow at 3pm"
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"extracted_action": new_action}
        )
        assert update_response.status_code == 200
        updated = update_response.json()
        assert updated["extracted_action"] == new_action
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert persisted["extracted_action"] == new_action
        
        # Restore original action
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"extracted_action": original_action}
        )
        
        print(f"✓ PUT /api/recordings/{recording_id} successfully updated extracted_action")
    
    def test_update_recording_add_links(self):
        """Test PUT /api/recordings/{id} adds links array"""
        # Get a recording to update
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_links = recordings[0].get("links", [])
        
        # Add links
        new_links = [
            {"label": "Google", "url": "https://google.com"},
            {"label": "GitHub", "url": "https://github.com"}
        ]
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"links": new_links}
        )
        assert update_response.status_code == 200
        updated = update_response.json()
        assert "links" in updated
        assert len(updated["links"]) == 2
        assert updated["links"][0]["label"] == "Google"
        assert updated["links"][0]["url"] == "https://google.com"
        assert updated["links"][1]["label"] == "GitHub"
        assert updated["links"][1]["url"] == "https://github.com"
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert len(persisted["links"]) == 2
        assert persisted["links"][0]["label"] == "Google"
        
        # Restore original links
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"links": original_links}
        )
        
        print(f"✓ PUT /api/recordings/{recording_id} successfully added links")
    
    def test_update_recording_remove_links(self):
        """Test PUT /api/recordings/{id} removes links (send empty array)"""
        # Get a recording to update
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        
        # First add some links
        test_links = [{"label": "Test Link", "url": "https://test.com"}]
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"links": test_links}
        )
        
        # Verify links were added
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert len(get_response.json()["links"]) == 1
        
        # Now remove links by sending empty array
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"links": []}
        )
        assert update_response.status_code == 200
        updated = update_response.json()
        assert "links" in updated
        assert len(updated["links"]) == 0
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert len(persisted["links"]) == 0
        
        print(f"✓ PUT /api/recordings/{recording_id} successfully removed links")
    
    def test_update_recording_multiple_fields(self):
        """Test PUT /api/recordings/{id} updates multiple fields at once"""
        # Get a recording to update
        list_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = list_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_data = recordings[0]
        
        # Update multiple fields
        updates = {
            "title": "TEST_Multi-field Update",
            "transcript": "TEST_Updated transcript with multiple fields",
            "extracted_action": "TEST_New action item",
            "links": [{"label": "Multi Test", "url": "https://multi.test"}]
        }
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json=updates
        )
        assert update_response.status_code == 200
        updated = update_response.json()
        assert updated["title"] == updates["title"]
        assert updated["transcript"] == updates["transcript"]
        assert updated["extracted_action"] == updates["extracted_action"]
        assert len(updated["links"]) == 1
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert persisted["title"] == updates["title"]
        assert persisted["transcript"] == updates["transcript"]
        
        # Restore original data
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={
                "title": original_data["title"],
                "transcript": original_data["transcript"],
                "extracted_action": original_data.get("extracted_action"),
                "links": original_data.get("links", [])
            }
        )
        
        print(f"✓ PUT /api/recordings/{recording_id} successfully updated multiple fields")
    
    def test_update_nonexistent_recording(self):
        """Test PUT /api/recordings/{id} with invalid ID returns 404"""
        response = requests.put(
            f"{BASE_URL}/api/recordings/nonexistent-id-12345",
            json={"title": "Should fail"}
        )
        assert response.status_code == 404
        print("✓ PUT /api/recordings/{invalid_id} correctly returns 404")


@pytest.fixture
def api_client():
    """Shared requests session"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session
