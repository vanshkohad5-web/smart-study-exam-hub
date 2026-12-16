"""Insert sample data for a local MongoDB demonstration."""

import os
from datetime import datetime, timezone

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv()

client = MongoClient(os.getenv("MONGO_URI", "mongodb://localhost:27017"))
database = client["smart_study"]

subjects = [
    {"name": "Mathematics", "detail": "Calculus · 18 topics", "demo": True},
    {"name": "Physics", "detail": "Mechanics · 12 topics", "demo": True},
    {"name": "English", "detail": "Literature · 9 topics", "demo": True},
]

tasks = [
    {"title": "Complete calculus practice set", "subject": "Mathematics", "completed": True, "demo": True},
    {"title": "Review motion and laws", "subject": "Physics", "completed": False, "demo": True},
]

now = datetime.now(timezone.utc)
for collection_name, documents in (("subjects", subjects), ("tasks", tasks)):
    collection = database[collection_name]
    for document in documents:
        document.update({"created_at": now, "updated_at": now})
        collection.update_one(
            {"name": document.get("name"), "demo": True}
            if "name" in document
            else {"title": document["title"], "demo": True},
            {"$set": document},
            upsert=True,
        )

print("Sample Smart Study data seeded successfully.")
