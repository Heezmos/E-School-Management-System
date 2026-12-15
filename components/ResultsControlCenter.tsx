"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  years: any[];
  terms: any[];
  classes: any[];
  cards: any[];
};

const EXAMPLE_BANDS = [
  "A,80,100,4.0,Excellent",
  "B,70,79,3.0,Very Good",
  "C,60,69,2.0,Good",
  "D,50,59,1.0,Pass",
  "F,0,49,0,Needs Improvement"
].join("\n");

export default function ResultsControlCenter({ years, terms, classes, cards }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [scales, setScales] = useState<any[]>([]);
  const [scaleLoading, setScaleLoading] = useState(true);
  const [scaleBusy, setScaleBusy] = useState(false);
  const [scaleError, setScaleError] = useState("");
  const [scaleName, setScaleName] = useState("School Grading Scale");
  const [bandsText, setBandsText] = useState(EXAMPLE_BANDS);

  async function loadScales() {
    setScaleLoading(true);
    const response = await fetch("/api/school-admin/grading-scale");
    const data = await response.json();
    setScaleLoading(false);
    if (!response.ok) {
      setScaleError(data.error || "Unable to load grading scales.");
      return;
    }
    setScaleError("");
    setScales(data.scales || []);
  }

  useEffect(() => {
    void loadScales();
  }, []);

  async function createScale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setScaleBusy(true);
    setScaleError("");
    const bands = bandsText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
      const [letter_grade, min, max, point, ...remark] = line.split(",");
      return {
        letter_grade,
        min_score: Number(min),
        max_score: Number(max),
        grade_point: point?.trim() ? Number(point) : null,
        remark: remark.join(",").trim() || null
      };
    });
    const response = await fetch("/api/school-admin/grading-scale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: scaleName, bands })
    });
    const data = await response.json();
    setScaleBusy(false);
    if (!response.ok) {
      setScaleError(data.error || "Unable to save grading scale.");
      return;
    }
    await loadScales();
    router.refresh();
  }

  async function makeDefault(scaleId: string) {
    setScaleBusy(true);
    setScaleError("");
    const response = await fetch("/api/school-admin/grading-scale", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scale_id: scaleId })
    });
    const data = await response.json();
    setScaleBusy(false);
    if (!response.ok) {
      setScaleError(data.error || "Unable to change the default grading scale.");
      return;
    }
    await loadScales();
    router.refresh();
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("generate");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/school-admin/results/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(form.entries())),
    });
    const data = await response.json();
    setBusy("");
    if (!response.ok) {
      alert(data.error || "Unable to generate results");
      return;
    }
    alert(`Generated results for ${data.students} students.`);
    router.refresh();
  }

  async function act(id: string, action: string) {
    setBusy(id + action);
    const response = await fetch("/api/school-admin/results/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report_card_id: id, action }),
    });
    const data = await response.json();
    setBusy("");
    if (!response.ok) {
      alert(data.error || "Action failed");
      return;
    }
    router.refresh();
  }

  const hasDefaultScale = scales.some((scale) => scale.status === "active" && scale.is_default);

  return (
    <>
      <section className="premium-panel">
        <div className="panelhead">
          <div>
            <h2>School Grading Scale</h2>
            <p className="note">Set the grading policy approved by this school before generating report cards.</p>
          </div>
        </div>
        {scaleError && <div className="empty" style={{ marginBottom: 14 }}>{scaleError}</div>}
        {scaleLoading ? <div className="empty">Loading grading scales...</div> : (
          <div style={{ marginBottom: 18 }}>
            {scales.length ? scales.map((scale) => (
              <div className="action" key={scale.id}>
                <div>
                  <strong>{scale.name}</strong>
                  <small>{(scale.grade_bands || []).slice().sort((a: any, b: any) => a.min_score - b.min_score).map((band: any) => `${band.letter_grade}: ${band.min_score}–${band.max_score}`).join(" · ")}</small>
                </div>
                {scale.is_default && scale.status === "active"
                  ? <span className="pill greenpill">Default</span>
                  : <button type="button" className="mini-btn" disabled={scaleBusy} onClick={() => makeDefault(scale.id)}>Set as default</button>}
              </div>
            )) : <div className="empty">No grading scale exists yet. Create one using the school's approved grading policy.</div>}
          </div>
        )}
        <form className="form-grid" onSubmit={createScale}>
          <label className="field">
            <span>Grading Scale Name</span>
            <input value={scaleName} onChange={(event) => setScaleName(event.target.value)} required maxLength={80} />
          </label>
          <label className="field" style={{ gridColumn: "1 / -1" }}>
            <span>Grade Bands — one per line</span>
            <textarea value={bandsText} onChange={(event) => setBandsText(event.target.value)} rows={6} required />
            <small>Format: Grade,Minimum,Maximum,Grade Point,Remark. The ranges must cover 0–100 without gaps or overlaps. The prefilled values are only an example; replace them with the school's approved policy.</small>
          </label>
          <div className="field" style={{ alignSelf: "end" }}>
            <button className="premium-button" disabled={scaleBusy || scaleLoading}>
              {scaleBusy ? "Saving..." : "Save and Make Default"}
            </button>
          </div>
        </form>
      </section>

      <section className="premium-panel" style={{ marginTop: 18 }}>
        <div className="panelhead">
          <div>
            <h2>Generate Term Results</h2>
            <p className="note">Compile published assessments into subject results and report cards.</p>
          </div>
        </div>
        {!hasDefaultScale && !scaleLoading && <div className="empty" style={{ marginBottom: 14 }}>A school-approved active grading scale is required before results can be generated.</div>}
        <form className="form-grid" onSubmit={generate}>
          <label className="field">
            <span>Academic Year</span>
            <select name="academic_year_id" required>
              <option value="">Select year</option>
              {years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Term</span>
            <select name="term_id" required>
              <option value="">Select term</option>
              {terms.map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Class</span>
            <select name="class_id" required>
              <option value="">Select class</option>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <div className="field" style={{ alignSelf: "end" }}>
            <button className="premium-button" disabled={!!busy || !hasDefaultScale || scaleLoading}>
              {busy === "generate" ? "Generating..." : "Generate Results"}
            </button>
          </div>
        </form>
      </section>

      <section className="premium-panel" style={{ marginTop: 18 }}>
        <div className="panelhead">
          <div>
            <h2>Report Cards</h2>
            <p className="note">Approve generated reports and publish them to students and parents.</p>
          </div>
        </div>
        <div className="tablewrap">
          <table className="premium-table">
            <thead><tr><th>STUDENT</th><th>CLASS</th><th>TERM</th><th>AVERAGE</th><th>GRADE</th><th>ATTENDANCE</th><th>POSITION</th><th>STATUS</th><th>ACTION</th></tr></thead>
            <tbody>
              {cards.length ? cards.map((card: any) => (
                <tr key={card.id}>
                  <td><b>{card.students?.first_name} {card.students?.last_name}</b><br/><small>{card.students?.student_number}</small></td>
                  <td>{card.classes?.name || "—"}</td>
                  <td>{card.terms?.name || "—"}</td>
                  <td>{card.overall_percentage == null ? "—" : `${Number(card.overall_percentage).toFixed(1)}%`}</td>
                  <td>{card.overall_grade || "—"}</td>
                  <td>{card.attendance_percentage == null ? "—" : `${Number(card.attendance_percentage).toFixed(1)}%`}</td>
                  <td>{card.class_position || "—"}</td>
                  <td><span className={`pill ${card.status === "published" || card.status === "approved" ? "greenpill" : "amberpill"}`}>{card.status}</span></td>
                  <td>
                    {card.status === "generated" ? (
                      <button className="mini-btn success-btn" disabled={!!busy} onClick={() => act(card.id, "approve")}>Approve</button>
                    ) : card.status === "approved" ? (
                      <button className="mini-btn success-btn" disabled={!!busy} onClick={() => act(card.id, "publish")}>Publish</button>
                    ) : <span>—</span>}
                  </td>
                </tr>
              )) : <tr><td colSpan={9}>No report cards generated yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
