"""
Phase 1A: Student Performance Dataset Generator (Kaggle Schema + SDD Columns)
Reference: M. R. Ibrahim, "Student performance dataset", Kaggle Notebook, 2025
Generates 1,500 realistic student academic records matching SDD FR-2.1, FR-2.2, and Table 4.2.
"""
import csv
import os
import random

random.seed(42)

DEPARTMENTS = [
    "Computer Science",
    "Software Engineering",
    "Data Science",
    "Information Systems",
    "Artificial Intelligence",
]

SEMESTERS = ["Fall 2024", "Spring 2025", "Fall 2025", "Spring 2026"]

FIRST_NAMES = [
    "Ayesha", "Muhammad", "Fatima", "Ali", "Zainab", "Hamza", "Maryam", "Bilal",
    "Rabia", "Usman", "Hira", "Saad", "Sana", "Tariq", "Noor", "Omar",
    "Maya", "Ethan", "Sofia", "Jordan", "Liam", "Amina", "Hassan", "Zoya",
    "Daniyal", "Iqra", "Fahad", "Maham", "Salman", "Kiran",
]

LAST_NAMES = [
    "Khan", "Ahmed", "Zahid", "Zafar", "Malik", "Raza", "Siddiqui", "Hussain",
    "Patel", "Brooks", "Nguyen", "Lee", "Qureshi", "Butt", "Sheikh", "Chaudhry",
    "Farooq", "Abbas", "Mirza", "Javed",
]


def clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def generate_dataset(output_path: str, num_records: int = 1500) -> None:
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    fieldnames = [
        "student_id",
        "student_name",
        "department",
        "semester",
        "previous_gpa",
        "attendance",
        "study_hours_week",
        "quiz_scores",
        "assignment_scores",
        "midterm_marks",
        "tutoring",
        "extracurricular",
        "actual_gpa",
    ]

    rows = []
    for i in range(1, num_records + 1):
        # Latent academic propensity creates realistic correlations across Low, Medium, and High risk tiers
        aptitude = random.gauss(0.56, 0.20)
        aptitude = clamp(aptitude, 0.12, 0.98)

        engagement = clamp(aptitude * 0.78 + random.gauss(0.14, 0.12), 0.15, 1.0)

        previous_gpa = round(clamp(1.10 + aptitude * 2.80 + random.gauss(0, 0.16), 0.60, 4.00), 2)
        attendance = round(clamp(44.0 + engagement * 53.0 + random.gauss(0, 4.5), 35.0, 100.0), 2)
        study_hours_week = round(clamp(2.5 + engagement * 24.0 + random.gauss(0, 2.5), 1.0, 35.0), 1)
        quiz_scores = round(clamp(30.0 + aptitude * 64.0 + random.gauss(0, 5.5), 20.0, 100.0), 2)
        assignment_scores = round(clamp(34.0 + (0.6 * aptitude + 0.4 * engagement) * 62.0 + random.gauss(0, 5.0), 20.0, 100.0), 2)
        midterm_marks = round(clamp(28.0 + aptitude * 66.0 + random.gauss(0, 6.0), 20.0, 100.0), 2)
        tutoring = 1 if (previous_gpa < 2.75 and random.random() < 0.55) or random.random() < 0.25 else 0
        extracurricular = 1 if random.random() < 0.42 else 0

        # Calibrated nonlinear GPA relationship (4.00 scale across Low >= 3.0, Medium 2.3-2.99, High < 2.3)
        tutoring_boost = 0.08 if tutoring == 1 else 0.0
        extra_effect = 0.04 if (extracurricular == 1 and study_hours_week >= 10) else (-0.03 if extracurricular == 1 else 0.0)
        attendance_penalty = -0.18 if attendance < 65.0 else 0.0

        raw_gpa = (
            0.42 * previous_gpa
            + 0.0085 * attendance
            + 0.016 * min(study_hours_week, 28.0)
            + 0.0065 * quiz_scores
            + 0.0070 * assignment_scores
            + 0.0085 * midterm_marks
            + tutoring_boost
            + extra_effect
            + attendance_penalty
            - 0.85
            + random.gauss(0, 0.07)
        )
        actual_gpa = round(clamp(raw_gpa, 0.00, 4.00), 2)

        rows.append(
            {
                "student_id": f"S-{20000 + i}",
                "student_name": f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}",
                "department": random.choice(DEPARTMENTS),
                "semester": random.choice(SEMESTERS),
                "previous_gpa": previous_gpa,
                "attendance": attendance,
                "study_hours_week": study_hours_week,
                "quiz_scores": quiz_scores,
                "assignment_scores": assignment_scores,
                "midterm_marks": midterm_marks,
                "tutoring": tutoring,
                "extracurricular": extracurricular,
                "actual_gpa": actual_gpa,
            }
        )

    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"Generated {len(rows)} student performance records at {output_path}")


if __name__ == "__main__":
    base_dir = os.path.dirname(os.path.abspath(__file__))
    generate_dataset(os.path.join(base_dir, "data", "student_performance_dataset.csv"), 1500)
