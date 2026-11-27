import React, { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:5000';

export default function App() {
  const [prevGpa, setPrevGpa] = useState('3.25');
  const [attendance, setAttendance] = useState('89');
  const [studyHours, setStudyHours] = useState('16');
  const [quiz, setQuiz] = useState('84');
  const [assignments, setAssignments] = useState('86');
  const [midterm, setMidterm] = useState('82');
  const [result, setResult] = useState<{
    predicted_gpa: number;
    risk_level: string;
    algorithm_used: string;
    recommendations: string[];
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const runPrediction = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/public/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previous_gpa: Number(prevGpa),
          attendance: Number(attendance),
          study_hours_week: Number(studyHours),
          quiz_scores: Number(quiz),
          assignment_scores: Number(assignments),
          midterm_marks: Number(midterm),
        }),
      });
      if (res.ok) {
        setResult(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.kicker}>SDD Cross-Platform Mobile Client</Text>
        <Text style={styles.title}>AI Based GPA Predictor</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Previous GPA (0.0 - 4.0)</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={prevGpa} onChangeText={setPrevGpa} />

          <Text style={styles.label}>Attendance %</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={attendance} onChangeText={setAttendance} />

          <Text style={styles.label}>Study Hours / Week</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={studyHours} onChangeText={setStudyHours} />

          <Text style={styles.label}>Quiz Scores (/100)</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={quiz} onChangeText={setQuiz} />

          <Text style={styles.label}>Assignment Scores (/100)</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={assignments} onChangeText={setAssignments} />

          <Text style={styles.label}>Midterm Marks (/100)</Text>
          <TextInput style={styles.input} keyboardType="numeric" value={midterm} onChangeText={setMidterm} />

          <TouchableOpacity style={styles.button} onPress={runPrediction} disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Predicting...' : 'Predict My GPA'}</Text>
          </TouchableOpacity>
        </View>

        {result && (
          <View style={styles.card}>
            <Text style={styles.kicker}>{result.algorithm_used}</Text>
            <Text style={styles.gpa}>{result.predicted_gpa.toFixed(2)} / 4.00</Text>
            <Text style={styles.risk}>Risk Classification: {result.risk_level}</Text>
            {result.recommendations?.map((rec, i) => (
              <Text key={i} style={styles.rec}>
                • {rec}
              </Text>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 20, gap: 16 },
  kicker: { fontSize: 12, fontWeight: '600', color: '#2563EB' },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A', marginBottom: 4 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  label: { fontSize: 12, fontWeight: '600', color: '#334155' },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: '#0F172A',
  },
  button: {
    marginTop: 8,
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  buttonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  gpa: { fontSize: 32, fontWeight: '800', color: '#0F172A' },
  risk: { fontSize: 14, fontWeight: '700', color: '#1E293B', marginBottom: 4 },
  rec: { fontSize: 13, color: '#475569', lineHeight: 19 },
});
