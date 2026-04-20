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


@pytest.fixture
def api_client():
    """Shared requests session"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session
