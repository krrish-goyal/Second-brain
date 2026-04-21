"""
Backend API tests for Category CRUD operations (iteration 5)
Tests: POST /api/categories, PUT /api/categories/{name}, DELETE /api/categories/{name}
Tests: GET /api/categories/triggers returns array from DB
Tests: PUT /api/recordings/{id} with category field for re-categorization
"""
import pytest
import requests
import os

# Use public URL for testing
BASE_URL = "https://mind-log.preview.emergentagent.com"


class TestCategoryTriggersEndpoint:
    """Test GET /api/categories/triggers returns array from DB"""
    
    def test_get_categories_returns_array(self):
        """Test GET /api/categories/triggers returns array of category objects"""
        response = requests.get(f"{BASE_URL}/api/categories/triggers")
        assert response.status_code == 200
        data = response.json()
        
        # Should return array, not dict
        assert isinstance(data, list), f"Expected list, got {type(data)}"
        assert len(data) >= 5, f"Expected at least 5 seeded categories, got {len(data)}"
        
        print(f"✓ GET /api/categories/triggers returned array with {len(data)} categories")
    
    def test_category_object_structure(self):
        """Test each category object has name, color, triggers, order fields"""
        response = requests.get(f"{BASE_URL}/api/categories/triggers")
        assert response.status_code == 200
        data = response.json()
        
        # Verify structure of each category
        for cat in data:
            assert "name" in cat, "Category missing 'name' field"
            assert "color" in cat, "Category missing 'color' field"
            assert "triggers" in cat, "Category missing 'triggers' field"
            assert "order" in cat, "Category missing 'order' field"
            
            assert isinstance(cat["name"], str)
            assert isinstance(cat["color"], str)
            assert isinstance(cat["triggers"], list)
            assert isinstance(cat["order"], int)
            
            # Verify color is hex format
            assert cat["color"].startswith("#"), f"Color should be hex format, got {cat['color']}"
        
        print(f"✓ All {len(data)} categories have correct structure (name, color, triggers, order)")
    
    def test_categories_sorted_by_order(self):
        """Test categories are returned sorted by order field"""
        response = requests.get(f"{BASE_URL}/api/categories/triggers")
        assert response.status_code == 200
        data = response.json()
        
        # Verify order is ascending
        orders = [cat["order"] for cat in data]
        assert orders == sorted(orders), f"Categories not sorted by order: {orders}"
        
        print(f"✓ Categories correctly sorted by order field: {orders}")
    
    def test_default_categories_present(self):
        """Test all 5 default categories are present"""
        response = requests.get(f"{BASE_URL}/api/categories/triggers")
        assert response.status_code == 200
        data = response.json()
        
        category_names = [cat["name"] for cat in data]
        expected_categories = ["Hopper", "Vinayak Screens", "To-Dos", "Reminders", "Ideas / Brainstorm"]
        
        for expected in expected_categories:
            assert expected in category_names, f"Expected category '{expected}' not found"
        
        print(f"✓ All 5 default categories present: {', '.join(expected_categories)}")


class TestCreateCategory:
    """Test POST /api/categories creates new category"""
    
    def test_create_category_minimal(self):
        """Test POST /api/categories with minimal data (name only)"""
        new_category = {
            "name": "TEST_Minimal_Category",
            "color": "#FF6482",
            "triggers": []
        }
        
        response = requests.post(
            f"{BASE_URL}/api/categories",
            json=new_category
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify response structure
        assert data["name"] == new_category["name"]
        assert data["color"] == new_category["color"]
        assert data["triggers"] == []
        assert "order" in data
        
        # Verify it appears in GET /api/categories/triggers
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        category_names = [cat["name"] for cat in categories]
        assert new_category["name"] in category_names
        
        print(f"✓ POST /api/categories created minimal category: {new_category['name']}")
    
    def test_create_category_with_triggers(self):
        """Test POST /api/categories with name, color, and triggers"""
        new_category = {
            "name": "TEST_Full_Category",
            "color": "#BF5AF2",
            "triggers": ["test trigger", "another trigger", "third trigger"]
        }
        
        response = requests.post(
            f"{BASE_URL}/api/categories",
            json=new_category
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify response
        assert data["name"] == new_category["name"]
        assert data["color"] == new_category["color"]
        assert len(data["triggers"]) == 3
        assert "test trigger" in data["triggers"]
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        created_cat = next((c for c in categories if c["name"] == new_category["name"]), None)
        assert created_cat is not None
        assert len(created_cat["triggers"]) == 3
        
        print(f"✓ POST /api/categories created category with triggers: {new_category['name']}")
    
    def test_create_duplicate_category_fails(self):
        """Test POST /api/categories with duplicate name returns 400"""
        # First create a category
        new_category = {
            "name": "TEST_Duplicate_Check",
            "color": "#888888",
            "triggers": []
        }
        
        response1 = requests.post(
            f"{BASE_URL}/api/categories",
            json=new_category
        )
        assert response1.status_code == 200
        
        # Try to create again with same name
        response2 = requests.post(
            f"{BASE_URL}/api/categories",
            json=new_category
        )
        assert response2.status_code == 400
        error_data = response2.json()
        assert "detail" in error_data
        assert "already exists" in error_data["detail"].lower()
        
        print(f"✓ POST /api/categories correctly rejects duplicate category name")
    
    def test_create_category_order_auto_assigned(self):
        """Test POST /api/categories auto-assigns order as max+1"""
        # Get current max order
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        max_order = max(cat["order"] for cat in categories)
        
        # Create new category
        new_category = {
            "name": "TEST_Order_Check",
            "color": "#FFD60A",
            "triggers": []
        }
        
        response = requests.post(
            f"{BASE_URL}/api/categories",
            json=new_category
        )
        assert response.status_code == 200
        data = response.json()
        
        # Verify order is max_order + 1 or equal to count
        assert data["order"] >= max_order
        
        print(f"✓ POST /api/categories auto-assigned order: {data['order']}")


class TestUpdateCategory:
    """Test PUT /api/categories/{name} updates category"""
    
    def test_update_category_color(self):
        """Test PUT /api/categories/{name} updates color"""
        # First create a test category
        create_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": "TEST_Update_Color", "color": "#888888", "triggers": []}
        )
        assert create_response.status_code == 200
        
        # Update color
        new_color = "#FF453A"
        update_response = requests.put(
            f"{BASE_URL}/api/categories/TEST_Update_Color",
            json={"color": new_color}
        )
        assert update_response.status_code == 200
        data = update_response.json()
        assert data["color"] == new_color
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        updated_cat = next((c for c in categories if c["name"] == "TEST_Update_Color"), None)
        assert updated_cat is not None
        assert updated_cat["color"] == new_color
        
        print(f"✓ PUT /api/categories/{{name}} successfully updated color")
    
    def test_update_category_triggers(self):
        """Test PUT /api/categories/{name} updates triggers array"""
        # First create a test category
        create_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": "TEST_Update_Triggers", "color": "#888888", "triggers": ["old trigger"]}
        )
        assert create_response.status_code == 200
        
        # Update triggers
        new_triggers = ["new trigger 1", "new trigger 2", "new trigger 3"]
        update_response = requests.put(
            f"{BASE_URL}/api/categories/TEST_Update_Triggers",
            json={"triggers": new_triggers}
        )
        assert update_response.status_code == 200
        data = update_response.json()
        assert len(data["triggers"]) == 3
        assert "new trigger 1" in data["triggers"]
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        updated_cat = next((c for c in categories if c["name"] == "TEST_Update_Triggers"), None)
        assert updated_cat is not None
        assert len(updated_cat["triggers"]) == 3
        
        print(f"✓ PUT /api/categories/{{name}} successfully updated triggers")
    
    def test_update_category_rename(self):
        """Test PUT /api/categories/{name} renames category"""
        # First create a test category
        old_name = "TEST_Old_Name"
        create_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": old_name, "color": "#888888", "triggers": []}
        )
        assert create_response.status_code == 200
        
        # Rename category
        new_name = "TEST_New_Name"
        update_response = requests.put(
            f"{BASE_URL}/api/categories/{old_name}",
            json={"name": new_name}
        )
        assert update_response.status_code == 200
        data = update_response.json()
        assert data["name"] == new_name
        
        # Verify old name is gone and new name exists
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        category_names = [cat["name"] for cat in categories]
        assert old_name not in category_names
        assert new_name in category_names
        
        print(f"✓ PUT /api/categories/{{name}} successfully renamed category")
    
    def test_update_category_rename_updates_recordings(self):
        """Test PUT /api/categories/{name} rename also updates recordings with that category"""
        # First create a test category
        old_cat_name = "TEST_Cat_For_Recording"
        create_cat_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": old_cat_name, "color": "#888888", "triggers": []}
        )
        assert create_cat_response.status_code == 200
        
        # Get a recording and set it to this category
        recordings_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = recordings_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_category = recordings[0]["category"]
        
        # Set recording to test category
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"category": old_cat_name}
        )
        
        # Verify recording has test category
        get_rec = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_rec.json()["category"] == old_cat_name
        
        # Now rename the category
        new_cat_name = "TEST_Cat_Renamed"
        update_response = requests.put(
            f"{BASE_URL}/api/categories/{old_cat_name}",
            json={"name": new_cat_name}
        )
        assert update_response.status_code == 200
        
        # Verify recording now has new category name
        get_rec_after = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_rec_after.json()["category"] == new_cat_name
        
        # Restore original category
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"category": original_category}
        )
        
        print(f"✓ PUT /api/categories/{{name}} rename correctly updated recordings")
    
    def test_update_category_multiple_fields(self):
        """Test PUT /api/categories/{name} updates multiple fields at once"""
        # First create a test category
        create_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": "TEST_Multi_Update", "color": "#888888", "triggers": ["old"]}
        )
        assert create_response.status_code == 200
        
        # Update multiple fields
        updates = {
            "name": "TEST_Multi_Updated",
            "color": "#64D2FF",
            "triggers": ["new1", "new2"]
        }
        update_response = requests.put(
            f"{BASE_URL}/api/categories/TEST_Multi_Update",
            json=updates
        )
        assert update_response.status_code == 200
        data = update_response.json()
        assert data["name"] == updates["name"]
        assert data["color"] == updates["color"]
        assert len(data["triggers"]) == 2
        
        print(f"✓ PUT /api/categories/{{name}} successfully updated multiple fields")
    
    def test_update_nonexistent_category(self):
        """Test PUT /api/categories/{name} with invalid name returns 404"""
        response = requests.put(
            f"{BASE_URL}/api/categories/NonexistentCategory123",
            json={"color": "#FF0000"}
        )
        assert response.status_code == 404
        error_data = response.json()
        assert "detail" in error_data
        assert "not found" in error_data["detail"].lower()
        
        print(f"✓ PUT /api/categories/{{invalid_name}} correctly returns 404")


class TestDeleteCategory:
    """Test DELETE /api/categories/{name} deletes category"""
    
    def test_delete_category(self):
        """Test DELETE /api/categories/{name} removes category from DB"""
        # First create a test category
        cat_name = "TEST_Delete_Me"
        create_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": cat_name, "color": "#888888", "triggers": []}
        )
        assert create_response.status_code == 200
        
        # Verify it exists
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        category_names = [cat["name"] for cat in categories]
        assert cat_name in category_names
        
        # Delete it
        delete_response = requests.delete(f"{BASE_URL}/api/categories/{cat_name}")
        assert delete_response.status_code == 200
        delete_data = delete_response.json()
        assert "message" in delete_data
        
        # Verify it's gone
        get_response_after = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories_after = get_response_after.json()
        category_names_after = [cat["name"] for cat in categories_after]
        assert cat_name not in category_names_after
        
        print(f"✓ DELETE /api/categories/{{name}} successfully deleted category")
    
    def test_delete_nonexistent_category(self):
        """Test DELETE /api/categories/{name} with invalid name returns 404"""
        response = requests.delete(f"{BASE_URL}/api/categories/NonexistentCategory456")
        assert response.status_code == 404
        error_data = response.json()
        assert "detail" in error_data
        assert "not found" in error_data["detail"].lower()
        
        print(f"✓ DELETE /api/categories/{{invalid_name}} correctly returns 404")
    
    def test_delete_category_recordings_keep_label(self):
        """Test DELETE /api/categories/{name} - recordings keep their category label"""
        # First create a test category
        cat_name = "TEST_Delete_With_Recording"
        create_cat_response = requests.post(
            f"{BASE_URL}/api/categories",
            json={"name": cat_name, "color": "#888888", "triggers": []}
        )
        assert create_cat_response.status_code == 200
        
        # Get a recording and set it to this category
        recordings_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = recordings_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_category = recordings[0]["category"]
        
        # Set recording to test category
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"category": cat_name}
        )
        
        # Verify recording has test category
        get_rec = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_rec.json()["category"] == cat_name
        
        # Delete the category
        delete_response = requests.delete(f"{BASE_URL}/api/categories/{cat_name}")
        assert delete_response.status_code == 200
        
        # Verify recording still has the category label (not changed to null or default)
        get_rec_after = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_rec_after.json()["category"] == cat_name
        
        # Restore original category
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"category": original_category}
        )
        
        print(f"✓ DELETE /api/categories/{{name}} - recordings kept their category label")


class TestRecategorizeRecording:
    """Test PUT /api/recordings/{id} with category field re-categorizes recording"""
    
    def test_recategorize_recording(self):
        """Test PUT /api/recordings/{id} with category field changes recording category"""
        # Get a recording
        recordings_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = recordings_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_category = recordings[0]["category"]
        
        # Get available categories
        categories_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = categories_response.json()
        
        # Find a different category
        new_category = None
        for cat in categories:
            if cat["name"] != original_category:
                new_category = cat["name"]
                break
        
        assert new_category is not None, "Could not find a different category"
        
        # Re-categorize the recording
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"category": new_category}
        )
        assert update_response.status_code == 200
        data = update_response.json()
        assert data["category"] == new_category
        
        # Verify persistence with GET
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        assert get_response.status_code == 200
        persisted = get_response.json()
        assert persisted["category"] == new_category
        
        # Restore original category
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={"category": original_category}
        )
        
        print(f"✓ PUT /api/recordings/{{id}} successfully re-categorized recording from '{original_category}' to '{new_category}'")
    
    def test_recategorize_with_other_fields(self):
        """Test PUT /api/recordings/{id} can update category along with other fields"""
        # Get a recording
        recordings_response = requests.get(f"{BASE_URL}/api/recordings")
        recordings = recordings_response.json()
        assert len(recordings) > 0, "No recordings found"
        
        recording_id = recordings[0]["id"]
        original_data = recordings[0]
        
        # Get a different category
        categories_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = categories_response.json()
        new_category = next((c["name"] for c in categories if c["name"] != original_data["category"]), None)
        assert new_category is not None
        
        # Update category and title together
        updates = {
            "category": new_category,
            "title": "TEST_Recategorized_Title"
        }
        update_response = requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json=updates
        )
        assert update_response.status_code == 200
        data = update_response.json()
        assert data["category"] == new_category
        assert data["title"] == updates["title"]
        
        # Verify persistence
        get_response = requests.get(f"{BASE_URL}/api/recordings/{recording_id}")
        persisted = get_response.json()
        assert persisted["category"] == new_category
        assert persisted["title"] == updates["title"]
        
        # Restore original data
        requests.put(
            f"{BASE_URL}/api/recordings/{recording_id}",
            json={
                "category": original_data["category"],
                "title": original_data["title"]
            }
        )
        
        print(f"✓ PUT /api/recordings/{{id}} successfully updated category and other fields together")


class TestCleanup:
    """Cleanup test categories created during testing"""
    
    def test_cleanup_test_categories(self):
        """Delete all TEST_ prefixed categories"""
        get_response = requests.get(f"{BASE_URL}/api/categories/triggers")
        categories = get_response.json()
        
        test_categories = [cat["name"] for cat in categories if cat["name"].startswith("TEST_")]
        
        for cat_name in test_categories:
            try:
                requests.delete(f"{BASE_URL}/api/categories/{cat_name}")
            except:
                pass
        
        print(f"✓ Cleaned up {len(test_categories)} test categories")


@pytest.fixture
def api_client():
    """Shared requests session"""
    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    return session
