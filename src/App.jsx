/* eslint-disable */
import { useState, useEffect, useRef } from "react";

// ── Storage helpers ──────────────────────────────────────────────────────────
const STORAGE_KEY = "bullet-journal-data";

async function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
async function saveData(data) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch {}
}

function exportData(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  a.href = url;
  a.download = `bullet-journal-backup-${date}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(file, onSuccess, onError) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed.categories || !parsed.entries) throw new Error("Invalid format");
      onSuccess(parsed);
    } catch {
      onError("Invalid backup file. Please use a file exported from this app.");
    }
  };
  reader.readAsText(file);
}

// ── Default categories ───────────────────────────────────────────────────────
const DEFAULT_CATEGORIES = [
  {
    id: "exercise", name: "Exercise", emoji: "🏃", color: "#4ade80", custom: "exercise",
    fields: []
  },
  {
    id: "inspiration", name: "Inspiration", emoji: "✨", color: "#f59e0b", custom: "inspiration",
    fields: [
      { id: "quote", label: "Quote / Insight", type: "textarea", placeholder: "Words that moved you..." },
      { id: "source", label: "Source", type: "text", placeholder: "Who said it or where you found it" },
      { id: "reflection", label: "Your reflection", type: "textarea", placeholder: "Why does this resonate?" },
    ]
  },
  {
    id: "games", name: "Games", emoji: "🎮", color: "#a78bfa", custom: "games",
    fields: []
  },
  {
    id: "shows", name: "Movies/Shows", emoji: "🎬", color: "#f87171", custom: "shows",
    fields: [
      { id: "title", label: "Title", type: "text", placeholder: "What did you watch?" },
      { id: "screentime", label: "Screen time (mins)", type: "number", placeholder: "e.g. 90" },
      { id: "rating", label: "Rating (1–5 ⭐)", type: "number", placeholder: "1–5" },
      { id: "thoughts", label: "Thoughts", type: "textarea", placeholder: "What struck you about it?" },
    ]
  },
  {
    id: "skills", name: "Skills", emoji: "🧠", color: "#38bdf8", custom: "skills",
    fields: []
  },
  {
    id: "misc", name: "Events", emoji: "📸", color: "#e879f9", custom: "misc",
    fields: []
  },
  {
    id: "hilo", name: "Hi & Lo", emoji: "🌊", color: "#fb7185", custom: "hilo",
    fields: []
  },
  {
    id: "weight", name: "Weight Tracker", emoji: "⚖️", color: "#a3e635", custom: "weight",
    fields: []
  },
];

const FIELD_ICONS = { weight: "⚖️", sugar: "🍬", note: "📝", quote: "💬", source: "📖", reflection: "🪞", game: "🕹️", result: "🏆", title: "🎞️", screentime: "⏱️", rating: "⭐", thoughts: "💭", skill: "💡", duration: "⏰", skillDays: "📅", skillHours: "🕐", skillMins: "⏱️", learned: "📚" };

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function getToday() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getThisMonth() {
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// ── Tiny chart for numeric fields ────────────────────────────────────────────
function Sparkline({ entries, fieldId, color }) {
  const nums = entries
    .map(e => ({ v: parseFloat(e.fields?.[fieldId]), d: e.date }))
    .filter(x => !isNaN(x.v))
    .slice(-14);
  if (nums.length < 2) return null;
  const min = Math.min(...nums.map(x => x.v));
  const max = Math.max(...nums.map(x => x.v));
  const W = 160, H = 40;
  const px = (i) => (i / (nums.length - 1)) * W;
  const py = (v) => H - ((v - min) / (max - min || 1)) * (H - 8) - 4;
  const path = nums.map((p, i) => `${i === 0 ? "M" : "L"}${px(i)},${py(p.v)}`).join(" ");
  return (
    <svg width={W} height={H} style={{ display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id={`sg-${fieldId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${path} L${px(nums.length - 1)},${H} L0,${H} Z`} fill={`url(#sg-${fieldId})`} />
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {nums.map((p, i) => (
        <circle key={i} cx={px(i)} cy={py(p.v)} r="3" fill={color} />
      ))}
    </svg>
  );
}

// ── Reusable Photo Manager (select + delete) ─────────────────────────────────
function PhotoManager({ photos = [], onRemove, onClearAll }) {
  const [selected, setSelected] = useState([]);

  function toggleSelect(idx) {
    setSelected(prev =>
      prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]
    );
  }

  function deleteSelected() {
    // Remove in reverse order to preserve indices
    const sorted = [...selected].sort((a, b) => b - a);
    let updated = [...photos];
    sorted.forEach(i => updated.splice(i, 1));
    onClearAll(updated);
    setSelected([]);
  }

  if (photos.length === 0) return null;

  return (
    <div style={{ marginTop: 8 }}>
      {/* Action bar — only shown when photos exist */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>
          {photos.length} photo{photos.length !== 1 ? "s" : ""}
          {selected.length > 0 && (
            <span style={{ color: "#f87171", marginLeft: 8 }}>· {selected.length} selected</span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {selected.length > 0 && (
            <>
              <button onClick={() => setSelected([])} style={{
                background: "rgba(255,255,255,0.06)", border: "none", borderRadius: 6,
                color: "rgba(255,255,255,0.5)", cursor: "pointer", padding: "4px 10px", fontSize: 11
              }}>Deselect all</button>
              <button onClick={deleteSelected} style={{
                background: "rgba(220,38,38,0.15)", border: "1px solid rgba(220,38,38,0.4)",
                borderRadius: 6, color: "#f87171", cursor: "pointer",
                padding: "4px 10px", fontSize: 11, fontWeight: 700
              }}>🗑️ Delete ({selected.length})</button>
            </>
          )}
          {selected.length === 0 && photos.length > 0 && (
            <button onClick={() => setSelected(photos.map((_, i) => i))} style={{
              background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 6, color: "rgba(255,255,255,0.4)", cursor: "pointer",
              padding: "4px 10px", fontSize: 11
            }}>Select all</button>
          )}
        </div>
      </div>

      {/* Photo grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {photos.map((photo, idx) => {
          const isSelected = selected.includes(idx);
          return (
            <div key={idx} onClick={() => toggleSelect(idx)} style={{
              position: "relative", borderRadius: 8, overflow: "hidden",
              aspectRatio: "1/1", background: "rgba(255,255,255,0.05)",
              cursor: "pointer",
              outline: isSelected ? "2px solid #f87171" : "2px solid transparent",
              transition: "outline 0.15s"
            }}>
              <img src={photo.dataUrl} alt={photo.name}
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", background: "rgba(0,0,0,0.3)",
                  opacity: isSelected ? 0.6 : 1, transition: "opacity 0.15s" }}
                onError={e => { e.target.style.display = "none"; e.target.nextSibling && (e.target.nextSibling.style.display = "flex"); }} />
              <div style={{ display: "none", position: "absolute", inset: 0,
                background: "rgba(255,255,255,0.04)", flexDirection: "column",
                alignItems: "center", justifyContent: "center", gap: 4 }}>
                <span style={{ fontSize: 20 }}>🚫</span>
                <span style={{ fontSize: 9, color: "rgba(255,255,255,0.4)", textAlign: "center" }}>Blocked</span>
              </div>
              {/* Selection indicator */}
              <div style={{
                position: "absolute", top: 5, left: 5,
                width: 20, height: 20, borderRadius: "50%",
                background: isSelected ? "#f87171" : "rgba(0,0,0,0.5)",
                border: "2px solid rgba(255,255,255,0.6)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 11, color: "#fff", fontWeight: 700, transition: "all 0.15s"
              }}>{isSelected ? "✓" : ""}</div>
              {/* Individual delete button */}
              <button onClick={e => { e.stopPropagation(); onRemove(idx); setSelected(prev => prev.filter(i => i !== idx)); }} style={{
                position: "absolute", top: 4, right: 4,
                background: "rgba(0,0,0,0.75)", border: "none", borderRadius: "50%",
                color: "#fff", cursor: "pointer", width: 22, height: 22, fontSize: 13,
                display: "flex", alignItems: "center", justifyContent: "center"
              }}>×</button>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", marginTop: 6, fontStyle: "italic" }}>
        Tap a photo to select · tap × to delete individually · or select multiple and delete all at once
      </div>
    </div>
  );
}

// ── Misc Tracker Form ────────────────────────────────────────────────────────
const EVENT_TYPES   = ["Wedding", "Birthday", "Vacation", "Date", "Others"];
const JOY_LEVELS = [
  { value: 0, label: "😶 Not at all", emoji: "😶" },
  { value: 1, label: "😕 Low",        emoji: "😕" },
  { value: 2, label: "😐 Neutral",    emoji: "😐" },
  { value: 3, label: "🙂 Good",       emoji: "🙂" },
  { value: 4, label: "😊 Happy",      emoji: "😊" },
  { value: 5, label: "🤩 Overjoyed",  emoji: "🤩" },
];
const EVENT_EMOJIS  = { Wedding: "💍", Birthday: "🎂", Vacation: "🏝️", Date: "💕", Others: "📌" };

function MiscLogForm({ form, setForm, color }) {
  const photoRef = useRef(null);
  function set(key, val) { setForm(p => ({ ...p, [key]: val })); }

  function handlePhotos(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const existing = form.photos || [];
    let loaded = 0;
    const newPhotos = [];
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        newPhotos.push({ name: file.name, dataUrl: ev.target.result });
        loaded++;
        if (loaded === files.length) {
          set("photos", [...existing, ...newPhotos]);
        }
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  }

  function removePhoto(idx) {
    set("photos", (form.photos || []).filter((_, i) => i !== idx));
  }

  return (
    <div>
      {/* Event type */}
      <FormRow label="🎉 Event Type" color={color}>
        <select value={form.eventType || ""} onChange={e => set("eventType", e.target.value)} style={selectStyle}>
          <option value="">— Select event type —</option>
          {EVENT_TYPES.map(t => (
            <option key={t} value={t}>{EVENT_EMOJIS[t]} {t}</option>
          ))}
        </select>
      </FormRow>

      {/* Event name — hidden for Birthday & Date, becomes "Country" for Vacation */}
      {!["Birthday", "Date"].includes(form.eventType) && (
        <FormRow label={form.eventType === "Vacation" ? "🌍 Country" : "📝 Event Name"} color={color}>
          <input value={form.eventName || ""} onChange={e => set("eventName", e.target.value)}
            placeholder={form.eventType === "Vacation"
              ? "e.g. Japan, Italy, Thailand..."
              : "e.g. John & Mary's Wedding, Conference theme..."}
            style={inputStyle} />
        </FormRow>
      )}

      {/* Birthday-specific fields */}
      {form.eventType === "Birthday" && (
        <>
          <FormRow label="🎂 Whose Birthday?" color={color}>
            <input value={form.birthdayPerson || ""} onChange={e => set("birthdayPerson", e.target.value)}
              placeholder="e.g. Mum, John, Sarah..."
              style={inputStyle} />
          </FormRow>
          <FormRow label="🔢 Age Celebrating" color={color}>
            <input type="number" min="1" max="150" value={form.birthdayAge || ""}
              onChange={e => set("birthdayAge", e.target.value)}
              placeholder="e.g. 30, 50, 21..."
              style={inputStyle} />
          </FormRow>
        </>
      )}

      {/* Venue — becomes "Number of Days" for Vacation */}
      <FormRow label={form.eventType === "Vacation" ? "📅 Number of Days" : "📍 Venue"} color={color}>
        <input
          type={form.eventType === "Vacation" ? "number" : "text"}
          min={form.eventType === "Vacation" ? "1" : undefined}
          value={form.venue || ""} onChange={e => set("venue", e.target.value)}
          placeholder={form.eventType === "Vacation"
            ? "e.g. 7, 14..."
            : "e.g. St Andrew's Cathedral, Marina Bay Sands..."}
          style={inputStyle} />
      </FormRow>

      {/* Companions */}
      <FormRow label="👥 Companions" color={color}>
        <input value={form.companions || ""} onChange={e => set("companions", e.target.value)}
          placeholder="e.g. Alice, Bob, the whole family..."
          style={inputStyle} />
      </FormRow>

      {/* Joy level slider */}
      <FormRow label="💛 Joy Level" color={color}>
        <div style={{ padding: "4px 0 12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>0 · Least joyful</span>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
              <span style={{ fontSize: 32 }}>{JOY_LEVELS[form.joyLevel ?? 3]?.emoji || "🙂"}</span>
              <span style={{ fontSize: 12, color, fontWeight: 700 }}>{JOY_LEVELS[form.joyLevel ?? 3]?.label || ""}</span>
            </div>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>5 · Most joyful</span>
          </div>
          <input
            type="range"
            min={0} max={5} step={1}
            value={form.joyLevel ?? 3}
            onChange={e => set("joyLevel", parseInt(e.target.value))}
            style={{
              width: "100%", accentColor: color, cursor: "pointer",
              height: 6, borderRadius: 4, outline: "none", appearance: "auto"
            }}
          />
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
            {JOY_LEVELS.map(j => (
              <span key={j.value} style={{
                fontSize: 18, cursor: "pointer", opacity: (form.joyLevel ?? 3) === j.value ? 1 : 0.3,
                transform: (form.joyLevel ?? 3) === j.value ? "scale(1.3)" : "scale(1)",
                display: "inline-block", transition: "all 0.15s"
              }} onClick={() => set("joyLevel", j.value)}>{j.emoji}</span>
            ))}
          </div>
        </div>
      </FormRow>

      {/* Notes */}
      <FormRow label="✍️ Memories / Notes" color={color}>
        <textarea value={form.miscNote || ""} onChange={e => set("miscNote", e.target.value)}
          placeholder="What made this moment worth keeping?..."
          rows={3} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.6 }} />
      </FormRow>

      {/* Photo upload — dual mode: file upload + URL */}
      <FormRow label="📷 Photos" color={color}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          <button onClick={() => photoRef.current?.click()} style={{
            padding: "10px", borderRadius: 10,
            border: `2px dashed ${color}55`, background: color + "0a",
            color: color, cursor: "pointer", fontSize: 12, fontWeight: 600,
          }}>📁 Upload File</button>
          <button onClick={() => set("showUrlInput", !form.showUrlInput)} style={{
            padding: "10px", borderRadius: 10,
            border: `2px dashed ${color}55`, background: color + "0a",
            color: color, cursor: "pointer", fontSize: 12, fontWeight: 600,
          }}>🔗 Add by URL</button>
        </div>
        <input ref={photoRef} type="file" accept="image/*" multiple onChange={handlePhotos}
          style={{ display: "none" }} />

        {/* URL input */}
        {form.showUrlInput && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
              <input
                value={form._urlInput || ""}
                onChange={e => set("_urlInput", e.target.value)}
                placeholder="Paste direct image URL (ends in .jpg, .png, .gif...)"
                style={{ ...inputStyle, flex: 1 }}
                onKeyDown={e => {
                  if (e.key === "Enter" && form._urlInput?.trim()) {
                    const url = form._urlInput.trim();
                    set("photos", [...(form.photos || []), { name: url, dataUrl: url, isUrl: true }]);
                    set("_urlInput", "");
                    set("showUrlInput", false);
                  }
                }}
              />
              <button onClick={() => {
                if (form._urlInput?.trim()) {
                  const url = form._urlInput.trim();
                  set("photos", [...(form.photos || []), { name: url, dataUrl: url, isUrl: true }]);
                  set("_urlInput", "");
                  set("showUrlInput", false);
                }
              }} style={{ ...inputStyle, width: "auto", padding: "10px 14px", cursor: "pointer", color, fontWeight: 700, background: color + "22", border: `1px solid ${color}55` }}>Add</button>
            </div>
            <div style={{ background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.25)", borderRadius: 8, padding: "8px 12px", fontSize: 11, color: "rgba(251,191,36,0.9)", lineHeight: 1.6 }}>
              ⚠️ <strong>For best results, use direct image links</strong> that end in <code>.jpg</code>, <code>.png</code>, or <code>.gif</code>.<br/>
              ✅ Works well: <strong>Imgur</strong> (imgur.com), <strong>Wikimedia</strong>, <strong>raw GitHub links</strong><br/>
              ❌ Usually blocked: Google Photos, Facebook, Instagram, iCloud<br/>
              💡 <strong>Tip:</strong> Upload to <a href="https://imgur.com" target="_blank" rel="noreferrer" style={{ color: "rgba(251,191,36,0.9)" }}>imgur.com</a> first → right-click image → Copy image address
            </div>
          </div>
        )}

        <div style={{ fontSize: 10, color: "rgba(255,255,255,0.25)", marginBottom: 8, fontStyle: "italic" }}>
          Best experience: use 📁 Upload File when running as a standalone app on your device
        </div>

        <PhotoManager
          photos={form.photos || []}
          onRemove={idx => removePhoto(idx)}
          onClearAll={updated => set("photos", updated)}
        />
      </FormRow>
    </div>
  );
}

// ── Misc Entry Card ───────────────────────────────────────────────────────────
function MiscEntryCard({ entry, cat, onDelete }) {
  const f = entry.fields;
  const joy = JOY_LEVELS.find(j => j.value === (typeof f.joyLevel === "number" ? f.joyLevel : parseInt(f.joyLevel ?? 3)));

  return (
    <div style={{
      background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
      borderRadius: 14, overflow: "hidden", marginBottom: 12,
      borderLeft: `3px solid ${cat.color}`
    }}>
      {/* Photo hero if available */}
      {(f.photos || []).length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(f.photos.length, 3)}, 1fr)`, gap: 2 }}>
          {f.photos.slice(0, 3).map((photo, idx) => (
            <div key={idx} style={{ position: "relative", overflow: "hidden" }}>
              <img src={photo.dataUrl} alt=""
                style={{ width: "100%", height: "auto", maxHeight: 200, objectFit: "contain", display: "block", background: "rgba(0,0,0,0.4)" }}
                onError={e => {
                  e.target.style.display = "none";
                  e.target.nextSibling && (e.target.nextSibling.style.display = "flex");
                }} />
              <div style={{
                display: "none", height: 160, background: "rgba(255,255,255,0.04)",
                flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6
              }}>
                <span style={{ fontSize: 28 }}>🚫</span>
                <span style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Image blocked by source</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <div style={{ padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
              {f.eventType && <span style={{ fontSize: 18 }}>{EVENT_EMOJIS[f.eventType] || "📌"}</span>}
              <span style={{ fontSize: 15, fontWeight: 700, color: cat.color }}>
                {f.eventType === "Birthday" && f.birthdayPerson
                  ? `${f.birthdayPerson}'s Birthday${f.birthdayAge ? ` · ${f.birthdayAge}` : ""}`
                  : f.eventName || f.eventType || "Untitled"}
              </span>
              {joy && <span style={{ fontSize: 18 }} title={joy.label}>{joy.emoji} <span style={{ fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{joy.value}/5</span></span>}
            </div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{formatDate(entry.date)}</div>
          </div>
          <DeleteButton onConfirm={() => onDelete(entry.id)} />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: f.miscNote ? 10 : 0 }}>
          {f.eventType && <GameBadge label="Event" value={f.eventType} color={cat.color} />}
          {f.birthdayPerson && <GameBadge label="🎂 Birthday" value={f.birthdayPerson} color={cat.color} />}
          {f.birthdayAge && <GameBadge label="🔢 Age" value={`Turning ${f.birthdayAge}`} color={cat.color} />}
          {f.venue && <GameBadge label={f.eventType === "Vacation" ? "📅 Days" : "📍 Venue"} value={f.eventType === "Vacation" ? `${f.venue} days` : f.venue} color={cat.color} />}
          {f.companions && <GameBadge label="👥 With" value={f.companions} color={cat.color} />}
          {f.joyLevel !== undefined && <GameBadge label="💛 Joy" value={`${joy?.emoji || ""} ${joy?.value ?? f.joyLevel}/5`} color={cat.color} />}
          {(f.photos || []).length > 0 && (
            <GameBadge label="📷 Photos" value={`${f.photos.length} photo${f.photos.length > 1 ? "s" : ""}`} color={cat.color} />
          )}
        </div>

        {f.miscNote && (
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", lineHeight: 1.6, marginTop: 8,
            fontStyle: "italic", borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: 10 }}>
            "{f.miscNote}"
          </div>
        )}
      </div>
    </div>
  );
}

// ── Misc History View ─────────────────────────────────────────────────────────
function MiscHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedType, setSelectedType] = useState("");

  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const availableTypes = [...new Set(entries.map(e => e.fields.eventType).filter(Boolean))];
  const firstDate = availableDates[0] || "";
  const firstType = availableTypes[0] || "";

  const filtered = filterMode === "date"
    ? entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate))
    : entries.filter(e => e.fields.eventType === (selectedType || firstType));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No memories logged yet. Start capturing moments! 📸
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["type", "🎉 By Event"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a date</div>
          <select value={selectedDate || firstDate} onChange={e => setSelectedDate(e.target.value)} style={selectStyle}>
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {filterMode === "type" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select event type</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {availableTypes.map(t => {
              const active = (selectedType || firstType) === t;
              return (
                <button key={t} onClick={() => setSelectedType(t)} style={{
                  padding: "8px 16px", borderRadius: 20, border: "1px solid",
                  borderColor: active ? cat.color : "rgba(255,255,255,0.1)",
                  background: active ? cat.color + "33" : "rgba(255,255,255,0.03)",
                  color: active ? cat.color : "rgba(255,255,255,0.45)",
                  cursor: "pointer", fontSize: 13, fontWeight: active ? 700 : 400, transition: "all 0.15s"
                }}>{EVENT_EMOJIS[t] || "📌"} {t}</button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{filtered.length} {filtered.length === 1 ? "entry" : "entries"} found</div>
        {filterMode === "date" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>No entries for this selection.</div>
      )}
      {filtered.map(entry => (
        <MiscEntryCard key={entry.id} entry={entry} cat={cat} onDelete={onDelete} />
      ))}
    </div>
  );
}

// ── Misc Stats View ───────────────────────────────────────────────────────────
function MiscStatsView({ entries, color }) {
  const total = entries.length;
  const thisYear = entries.filter(e => e.date.startsWith(String(new Date().getFullYear()))).length;
  const withPhotos = entries.filter(e => (e.fields.photos || []).length > 0).length;
  const totalPhotos = entries.reduce((s, e) => s + (e.fields.photos || []).length, 0);

  const eventCounts = {};
  EVENT_TYPES.forEach(t => { eventCounts[t] = 0; });
  entries.forEach(e => { if (e.fields.eventType) eventCounts[e.fields.eventType] = (eventCounts[e.fields.eventType] || 0) + 1; });

  const joyCounts = {};
  JOY_LEVELS.forEach(j => { joyCounts[j.value] = 0; });
  entries.forEach(e => {
    const v = typeof e.fields.joyLevel === "number" ? e.fields.joyLevel : parseInt(e.fields.joyLevel ?? -1);
    if (v >= 0 && v <= 5) joyCounts[v] = (joyCounts[v] || 0) + 1;
  });
  const avgJoy = entries.length
    ? (entries.reduce((s, e) => s + (typeof e.fields.joyLevel === "number" ? e.fields.joyLevel : parseInt(e.fields.joyLevel ?? 3)), 0) / entries.length).toFixed(1)
    : "—";

  const maxEvent = Math.max(...Object.values(eventCounts), 1);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10, marginBottom: 20 }}>
        {[
          { label: "Memories", value: total, icon: "📸" },
          { label: "This Year", value: thisYear, icon: "🗓️" },
          { label: "With Photos", value: withPhotos, icon: "🖼️" },
          { label: "Total Photos", value: totalPhotos, icon: "📷" },
        ].map(s => (
          <div key={s.label} style={{
            background: "rgba(255,255,255,0.03)", border: `1px solid ${color}33`,
            borderRadius: 12, padding: 14, textAlign: "center"
          }}>
            <div style={{ fontSize: 24, marginBottom: 6 }}>{s.icon}</div>
            <div style={{ fontSize: 26, fontWeight: 800, color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Event type breakdown */}
      {total > 0 && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 14 }}>🎉 Events by Type</div>
          {EVENT_TYPES.filter(t => eventCounts[t] > 0).map(t => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <div style={{ width: 28, fontSize: 16, textAlign: "center" }}>{EVENT_EMOJIS[t]}</div>
              <div style={{ width: 80, fontSize: 12, color: "rgba(255,255,255,0.6)" }}>{t}</div>
              <div style={{ flex: 1, height: 26, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden" }}>
                <div style={{
                  height: "100%", borderRadius: 6,
                  width: `${(eventCounts[t] / maxEvent) * 100}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}88)`
                }} />
              </div>
              <div style={{ width: 28, fontSize: 12, color, fontWeight: 700 }}>{eventCounts[t]}</div>
            </div>
          ))}
        </div>
      )}

      {/* Joy breakdown */}
      {total > 0 && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 14 }}>💛 Joy Level Breakdown</div>
          <div style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>Average Joy Score</div>
            <div style={{ fontSize: 22, fontWeight: 800, color }}>{avgJoy} <span style={{ fontSize: 13, opacity: 0.5 }}>/ 5</span></div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
            {JOY_LEVELS.map(j => (
              <div key={j.value} style={{
                background: `${color}11`, border: `1px solid ${color}33`,
                borderRadius: 10, padding: "10px 4px", textAlign: "center"
              }}>
                <div style={{ fontSize: 22, marginBottom: 4 }}>{j.emoji}</div>
                <div style={{ fontSize: 18, fontWeight: 800, color }}>{joyCounts[j.value] || 0}</div>
                <div style={{ fontSize: 9, color: "rgba(255,255,255,0.35)", marginTop: 2 }}>{j.value}/5</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {total === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
          No memories yet. Start capturing moments! 📸
        </div>
      )}
    </div>
  );
}

// ── Weight Tracker Form ───────────────────────────────────────────────────────
const WEIGHT_FEELINGS = [
  { value: "Good",           emoji: "😊", color: "#4ade80" },
  { value: "Way to go",      emoji: "💪", color: "#f59e0b" },
  { value: "Dare not see",   emoji: "😬", color: "#f87171" },
];

function WeightLogForm({ form, setForm, color }) {
  function set(key, val) { setForm(p => ({ ...p, [key]: val })); }
  const feeling = form.weightFeeling || "";
  const current = parseFloat(form.currentWeight) || 0;
  const target  = parseFloat(form.targetWeight)  || 0;
  const diff    = current && target ? (current - target).toFixed(1) : null;

  return (
    <div>
      {/* Current weight */}
      <FormRow label="⚖️ Current Weight (kg)" color={color}>
        <input type="number" min="0" step="0.1" value={form.currentWeight || ""}
          onChange={e => set("currentWeight", e.target.value)}
          placeholder="e.g. 72.5"
          style={inputStyle} />
      </FormRow>

      {/* Target weight */}
      <FormRow label="🎯 Target Weight (kg)" color={color}>
        <input type="number" min="0" step="0.1" value={form.targetWeight || ""}
          onChange={e => set("targetWeight", e.target.value)}
          placeholder="e.g. 68.0"
          style={inputStyle} />
      </FormRow>

      {/* Live diff indicator */}
      {diff !== null && current > 0 && target > 0 && (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "center", gap: 12,
          padding: "12px 16px", borderRadius: 10, marginBottom: 18,
          background: parseFloat(diff) <= 0 ? "rgba(74,222,128,0.08)" : "rgba(248,113,113,0.08)",
          border: `1px solid ${parseFloat(diff) <= 0 ? "rgba(74,222,128,0.25)" : "rgba(248,113,113,0.25)"}`,
        }}>
          <span style={{ fontSize: 24 }}>{parseFloat(diff) <= 0 ? "🎉" : "📉"}</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: parseFloat(diff) <= 0 ? "#4ade80" : "#f87171" }}>
              {parseFloat(diff) <= 0 ? `${Math.abs(diff)} kg below target!` : `${diff} kg to go`}
            </div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>
              {current} kg current · {target} kg target
            </div>
          </div>
        </div>
      )}

      {/* How do you feel — radio buttons */}
      <FormRow label="💭 How do you feel about your current weight?" color={color}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {WEIGHT_FEELINGS.map(f => (
            <label key={f.value} onClick={() => set("weightFeeling", f.value)} style={{
              display: "flex", alignItems: "center", gap: 12,
              padding: "12px 16px", borderRadius: 10, cursor: "pointer",
              border: `2px solid ${feeling === f.value ? f.color : "rgba(255,255,255,0.1)"}`,
              background: feeling === f.value ? f.color + "18" : "rgba(255,255,255,0.03)",
              transition: "all 0.15s"
            }}>
              <input type="radio" name="weightFeeling" value={f.value}
                checked={feeling === f.value} onChange={() => set("weightFeeling", f.value)}
                style={{ accentColor: f.color, width: 18, height: 18, flexShrink: 0 }} />
              <span style={{ fontSize: 22 }}>{f.emoji}</span>
              <span style={{ fontSize: 14, fontWeight: feeling === f.value ? 700 : 400,
                color: feeling === f.value ? f.color : "rgba(255,255,255,0.6)" }}>
                {f.value}
              </span>
              {feeling === f.value && (
                <span style={{ marginLeft: "auto", fontSize: 11, color: f.color, fontWeight: 600 }}>Selected ✓</span>
              )}
            </label>
          ))}
        </div>
      </FormRow>
    </div>
  );
}

// ── Weight History View ───────────────────────────────────────────────────────
function WeightHistoryView({ entries, cat, onDelete }) {
  const [selectedDate, setSelectedDate] = useState("");
  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const firstDate = availableDates[0] || "";
  const filtered = entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start tracking your weight! ⚖️
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a date</div>
        <select value={selectedDate || firstDate} onChange={e => setSelectedDate(e.target.value)} style={selectStyle}>
          {availableDates.map(d => (
            <option key={d} value={d}>
              {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{filtered.length} {filtered.length === 1 ? "entry" : "entries"}</div>
        <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
          {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </div>
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>No entries for this date.</div>
      )}

      {filtered.map(entry => {
        const f = entry.fields;
        const diff = f.currentWeight && f.targetWeight
          ? (parseFloat(f.currentWeight) - parseFloat(f.targetWeight)).toFixed(1) : null;
        const wf = WEIGHT_FEELINGS.find(x => x.value === f.weightFeeling);
        return (
          <div key={entry.id} style={{
            background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
            borderRadius: 14, padding: 18, marginBottom: 12,
            borderLeft: `3px solid ${wf?.color || cat.color}`
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{formatDate(entry.date)}</div>
              <DeleteButton onConfirm={() => onDelete(entry.id)} />
            </div>

            {/* Weight display */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
              <div style={{ background: `${cat.color}11`, border: `1px solid ${cat.color}33`, borderRadius: 10, padding: "12px", textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>⚖️ CURRENT</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: cat.color }}>{f.currentWeight || "—"}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>kg</div>
              </div>
              <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: "12px", textAlign: "center" }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>🎯 TARGET</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: "rgba(255,255,255,0.6)" }}>{f.targetWeight || "—"}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>kg</div>
              </div>
            </div>

            {/* Diff bar */}
            {diff !== null && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>
                  <span>{parseFloat(diff) <= 0 ? "🎉 Target reached!" : `📉 ${diff} kg to go`}</span>
                  <span style={{ color: parseFloat(diff) <= 0 ? "#4ade80" : "#f87171", fontWeight: 600 }}>
                    {parseFloat(diff) <= 0 ? `${Math.abs(diff)} kg below` : `${diff} kg above`} target
                  </span>
                </div>
                {parseFloat(diff) > 0 && f.targetWeight && f.currentWeight && (
                  <div style={{ height: 6, background: "rgba(255,255,255,0.07)", borderRadius: 4, overflow: "hidden" }}>
                    <div style={{
                      height: "100%", borderRadius: 4,
                      width: `${Math.min((parseFloat(f.targetWeight) / parseFloat(f.currentWeight)) * 100, 100)}%`,
                      background: "linear-gradient(90deg, #f87171, #f59e0b)"
                    }} />
                  </div>
                )}
              </div>
            )}

            {/* Feeling */}
            {wf && (
              <div style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                padding: "6px 14px", borderRadius: 20,
                background: wf.color + "18", border: `1px solid ${wf.color}44`
              }}>
                <span style={{ fontSize: 18 }}>{wf.emoji}</span>
                <span style={{ fontSize: 13, color: wf.color, fontWeight: 600 }}>{wf.value}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Weight Stats View ─────────────────────────────────────────────────────────
function WeightStatsView({ entries, color }) {
  const withWeight = entries.filter(e => e.fields.currentWeight);
  const latest = withWeight[0];
  const avg = withWeight.length
    ? (withWeight.reduce((s, e) => s + parseFloat(e.fields.currentWeight), 0) / withWeight.length).toFixed(1)
    : null;
  const trend = withWeight.length >= 2
    ? (parseFloat(withWeight[0].fields.currentWeight) - parseFloat(withWeight[withWeight.length - 1].fields.currentWeight)).toFixed(1)
    : null;

  const feelingCounts = {};
  WEIGHT_FEELINGS.forEach(f => { feelingCounts[f.value] = 0; });
  entries.forEach(e => { if (e.fields.weightFeeling) feelingCounts[e.fields.weightFeeling] = (feelingCounts[e.fields.weightFeeling] || 0) + 1; });

  const weights = [...withWeight].reverse().slice(-14);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 20 }}>
        {[
          { label: "Entries", value: entries.length, icon: "📋" },
          { label: "Latest (kg)", value: latest?.fields.currentWeight || "—", icon: "⚖️" },
          { label: "Avg (kg)", value: avg || "—", icon: "📊" },
        ].map(s => (
          <div key={s.label} style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${color}33`, borderRadius: 12, padding: "14px 10px", textAlign: "center" }}>
            <div style={{ fontSize: 22, marginBottom: 6 }}>{s.icon}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {trend !== null && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20, marginBottom: 16, textAlign: "center" }}>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.08em" }}>Overall Trend</div>
          <div style={{ fontSize: 32, fontWeight: 900, color: parseFloat(trend) < 0 ? "#4ade80" : parseFloat(trend) > 0 ? "#f87171" : color }}>
            {parseFloat(trend) < 0 ? "▼" : parseFloat(trend) > 0 ? "▲" : "—"} {Math.abs(parseFloat(trend))} kg
          </div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginTop: 4 }}>
            {parseFloat(trend) < 0 ? "lost since first entry 🎉" : parseFloat(trend) > 0 ? "gained since first entry" : "no change"}
          </div>
        </div>
      )}

      {/* Sparkline */}
      {weights.length >= 2 && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color, marginBottom: 14 }}>📈 Weight Trend (last 14)</div>
          <Sparkline entries={weights} fieldId="currentWeight" color={color} />
        </div>
      )}

      {/* Feeling breakdown */}
      <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color, marginBottom: 14 }}>💭 How You Feel</div>
        {WEIGHT_FEELINGS.map(f => (
          <div key={f.value} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <span style={{ fontSize: 20, width: 24 }}>{f.emoji}</span>
            <div style={{ width: 110, fontSize: 12, color: "rgba(255,255,255,0.6)" }}>{f.value}</div>
            <div style={{ flex: 1, height: 26, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden" }}>
              <div style={{
                height: "100%", borderRadius: 6,
                width: `${entries.length ? (feelingCounts[f.value] / entries.length) * 100 : 0}%`,
                background: f.color, transition: "width 0.4s"
              }} />
            </div>
            <div style={{ width: 24, fontSize: 12, color: f.color, fontWeight: 700, textAlign: "right" }}>{feelingCounts[f.value]}</div>
          </div>
        ))}
      </div>

      {entries.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
          No entries yet. Start tracking! ⚖️
        </div>
      )}
    </div>
  );
}

// ── Hi & Lo Slider config ────────────────────────────────────────────────────
const HILO_LEVELS = [
  { value: 0, label: "💔 Rock Bottom",  emoji: "💔" },
  { value: 1, label: "😞 Very Low",     emoji: "😞" },
  { value: 2, label: "😕 Low",          emoji: "😕" },
  { value: 3, label: "😐 Neutral",      emoji: "😐" },
  { value: 4, label: "🙂 Good",         emoji: "🙂" },
  { value: 5, label: "😊 Happy",        emoji: "😊" },
  { value: 6, label: "😄 Very Happy",   emoji: "😄" },
  { value: 7, label: "🤩 Overjoyed",    emoji: "🤩" },
];

// ── Hi & Lo Log Form ─────────────────────────────────────────────────────────
function HiLoLogForm({ form, setForm, color }) {
  const photoRef = useRef(null);
  function set(key, val) { setForm(p => ({ ...p, [key]: val })); }
  const type = form.hiloType || "High";
  const level = HILO_LEVELS[form.hiloLevel ?? 3];
  const isHigh = type === "High";
  const typeColor = isHigh ? "#4ade80" : "#f87171";

  function handlePhotos(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const existing = form.hiloPhotos || [];
    let loaded = 0; const newPhotos = [];
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        newPhotos.push({ name: file.name, dataUrl: ev.target.result });
        loaded++;
        if (loaded === files.length) set("hiloPhotos", [...existing, ...newPhotos]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  }

  function removePhoto(idx) {
    set("hiloPhotos", (form.hiloPhotos || []).filter((_, i) => i !== idx));
  }

  return (
    <div>
      {/* Radio — High or Low */}
      <FormRow label="📌 This entry is a..." color={color}>
        <div style={{ display: "flex", gap: 12 }}>
          {["High", "Low"].map(t => (
            <label key={t} onClick={() => set("hiloType", t)} style={{
              flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
              gap: 10, padding: "14px", borderRadius: 10, cursor: "pointer",
              border: `2px solid ${type === t ? (t === "High" ? "#4ade80" : "#f87171") : "rgba(255,255,255,0.1)"}`,
              background: type === t ? (t === "High" ? "rgba(74,222,128,0.1)" : "rgba(248,113,113,0.1)") : "rgba(255,255,255,0.03)",
              transition: "all 0.15s"
            }}>
              <input type="radio" name="hiloType" value={t} checked={type === t}
                onChange={() => set("hiloType", t)}
                style={{ accentColor: t === "High" ? "#4ade80" : "#f87171", width: 18, height: 18 }} />
              <span style={{ fontSize: 20 }}>{t === "High" ? "⬆️" : "⬇️"}</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: type === t ? (t === "High" ? "#4ade80" : "#f87171") : "rgba(255,255,255,0.5)" }}>
                {t}
              </span>
            </label>
          ))}
        </div>
      </FormRow>

      {/* Single description text box */}
      <FormRow label={isHigh ? "⬆️ Why is this a High?" : "⬇️ Why is this a Low?"} color={typeColor}>
        <textarea value={form.hiloDesc || ""} onChange={e => set("hiloDesc", e.target.value)}
          placeholder={isHigh
            ? "A win, a moment of joy, something that went well, someone who made you smile..."
            : "A challenge, a disappointment, something that was hard, a worry on your mind..."}
          rows={4} style={{
            ...inputStyle, resize: "vertical", lineHeight: 1.6,
            borderColor: typeColor + "55",
            background: isHigh ? "rgba(74,222,128,0.04)" : "rgba(248,113,113,0.04)"
          }} />
      </FormRow>

      {/* Happiness / unhappiness slider */}
      <FormRow label={isHigh ? "😊 Happiness Level" : "😔 Unhappiness Level"} color={typeColor}>
        <div style={{ padding: "4px 0 12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>{isHigh ? "0 · Not much" : "0 · Barely"}</span>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
              <span style={{ fontSize: 34 }}>{level?.emoji || "😐"}</span>
              <span style={{ fontSize: 12, color: typeColor, fontWeight: 700 }}>{level?.label || ""}</span>
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{form.hiloLevel ?? 3} / 7</span>
            </div>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.35)" }}>{isHigh ? "7 · Overjoyed" : "7 · Rock Bottom"}</span>
          </div>
          <input type="range" min={0} max={7} step={1}
            value={form.hiloLevel ?? 3}
            onChange={e => set("hiloLevel", parseInt(e.target.value))}
            style={{ width: "100%", accentColor: typeColor, cursor: "pointer", height: 6, borderRadius: 4 }} />
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
            {HILO_LEVELS.map(l => (
              <span key={l.value} onClick={() => set("hiloLevel", l.value)} style={{
                fontSize: 18, cursor: "pointer",
                opacity: (form.hiloLevel ?? 3) === l.value ? 1 : 0.25,
                transform: (form.hiloLevel ?? 3) === l.value ? "scale(1.35)" : "scale(1)",
                display: "inline-block", transition: "all 0.15s"
              }}>{l.emoji}</span>
            ))}
          </div>
        </div>
      </FormRow>

      {/* Photo upload */}
      <FormRow label="📷 Photos" color={color}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          <button onClick={() => photoRef.current?.click()} style={{
            padding: "10px", borderRadius: 10, border: `2px dashed ${color}55`,
            background: color + "0a", color, cursor: "pointer", fontSize: 12, fontWeight: 600,
          }}>📁 Upload File</button>
          <button onClick={() => set("showHiloUrlInput", !form.showHiloUrlInput)} style={{
            padding: "10px", borderRadius: 10, border: `2px dashed ${color}55`,
            background: color + "0a", color, cursor: "pointer", fontSize: 12, fontWeight: 600,
          }}>🔗 Add by URL</button>
        </div>
        <input ref={photoRef} type="file" accept="image/*" multiple onChange={handlePhotos} style={{ display: "none" }} />
        {form.showHiloUrlInput && (
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input value={form._hiloUrlInput || ""} onChange={e => set("_hiloUrlInput", e.target.value)}
              placeholder="Paste direct image URL..." style={{ ...inputStyle, flex: 1 }}
              onKeyDown={e => {
                if (e.key === "Enter" && form._hiloUrlInput?.trim()) {
                  const url = form._hiloUrlInput.trim();
                  set("hiloPhotos", [...(form.hiloPhotos || []), { name: url, dataUrl: url, isUrl: true }]);
                  set("_hiloUrlInput", ""); set("showHiloUrlInput", false);
                }
              }} />
            <button onClick={() => {
              if (form._hiloUrlInput?.trim()) {
                const url = form._hiloUrlInput.trim();
                set("hiloPhotos", [...(form.hiloPhotos || []), { name: url, dataUrl: url, isUrl: true }]);
                set("_hiloUrlInput", ""); set("showHiloUrlInput", false);
              }
            }} style={{ ...inputStyle, width: "auto", padding: "10px 14px", cursor: "pointer", color, fontWeight: 700, background: color + "22", border: `1px solid ${color}55` }}>Add</button>
          </div>
        )}
        <PhotoManager
          photos={form.hiloPhotos || []}
          onRemove={idx => removePhoto(idx)}
          onClearAll={updated => set("hiloPhotos", updated)}
        />
      </FormRow>
    </div>
  );
}

// ── Hi & Lo Entry Card ────────────────────────────────────────────────────────
function HiLoEntryCard({ entry, onDelete, color }) {
  const f = entry.fields;
  const isHigh = (f.hiloType || "High") === "High";
  const level = HILO_LEVELS[typeof f.hiloLevel === "number" ? f.hiloLevel : parseInt(f.hiloLevel ?? 3)];
  const typeColor = isHigh ? "#4ade80" : "#f87171";

  return (
    <div style={{
      background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
      borderRadius: 14, overflow: "hidden", marginBottom: 12,
      borderLeft: `3px solid ${typeColor}`
    }}>
      {(f.hiloPhotos || []).length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(f.hiloPhotos.length, 3)}, 1fr)`, gap: 2 }}>
          {f.hiloPhotos.slice(0, 3).map((photo, idx) => (
            <img key={idx} src={photo.dataUrl} alt=""
              style={{ width: "100%", height: "auto", maxHeight: 180, objectFit: "contain", display: "block", background: "rgba(0,0,0,0.4)" }}
              onError={e => { e.target.style.display = "none"; }} />
          ))}
        </div>
      )}
      <div style={{ padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 28 }}>{isHigh ? "⬆️" : "⬇️"}</span>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: typeColor }}>{isHigh ? "High" : "Low"}</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{formatDate(entry.date)}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 22 }}>{level?.emoji}</div>
              <div style={{ fontSize: 10, color: typeColor, fontWeight: 600 }}>{f.hiloLevel ?? 3}/7</div>
            </div>
            <DeleteButton onConfirm={() => onDelete(entry.id)} />
          </div>
        </div>

        {/* Level bar */}
        <div style={{ height: 5, background: "rgba(255,255,255,0.07)", borderRadius: 4, marginBottom: 12, overflow: "hidden" }}>
          <div style={{
            height: "100%", borderRadius: 4,
            width: `${((f.hiloLevel ?? 3) / 7) * 100}%`,
            background: isHigh ? "linear-gradient(90deg,#4ade80,#22d3ee)" : "linear-gradient(90deg,#f87171,#fb923c)"
          }} />
        </div>

        {f.hiloDesc && (
          <div>
            <div style={{ fontSize: 10, color: typeColor, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>
              {isHigh ? "⬆️ Why it's a High" : "⬇️ Why it's a Low"}
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", lineHeight: 1.6 }}>{f.hiloDesc}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Hi & Lo History View ──────────────────────────────────────────────────────
function HiLoHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedType, setSelectedType] = useState("High");

  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const firstDate = availableDates[0] || "";

  const filtered = filterMode === "date"
    ? entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate))
    : entries.filter(e => (e.fields.hiloType || "High") === selectedType);

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start capturing your highs and lows! 🌊
      </div>
    );
  }

  return (
    <div>
      {/* Filter toggle */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["type", "⬆️⬇️ By High / Low"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {/* Date dropdown */}
      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a date</div>
          <select value={selectedDate || firstDate} onChange={e => setSelectedDate(e.target.value)} style={selectStyle}>
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* High / Low toggle */}
      {filterMode === "type" && (
        <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
          {[["High", "⬆️", "#4ade80"], ["Low", "⬇️", "#f87171"]].map(([t, icon, tc]) => (
            <button key={t} onClick={() => setSelectedType(t)} style={{
              flex: 1, padding: "12px", borderRadius: 10, border: `2px solid`,
              borderColor: selectedType === t ? tc : "rgba(255,255,255,0.1)",
              background: selectedType === t ? tc + "22" : "rgba(255,255,255,0.03)",
              color: selectedType === t ? tc : "rgba(255,255,255,0.45)",
              cursor: "pointer", fontSize: 15, fontWeight: 700, transition: "all 0.15s"
            }}>{icon} {t}</button>
          ))}
        </div>
      )}

      {/* Results header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{filtered.length} {filtered.length === 1 ? "entry" : "entries"}</div>
        {filterMode === "date" && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
        {filterMode === "type" && (
          <div style={{ fontSize: 12, color: selectedType === "High" ? "#4ade80" : "#f87171", fontWeight: 600 }}>
            {selectedType === "High" ? "⬆️ All Highs" : "⬇️ All Lows"}
          </div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>No entries for this selection.</div>
      )}
      {filtered.map(entry => (
        <HiLoEntryCard key={entry.id} entry={entry} color={cat.color} onDelete={(id) => onDelete(id)} />
      ))}
    </div>
  );
}

// ── Hi & Lo Stats View ────────────────────────────────────────────────────────
function HiLoStatsView({ entries, color }) {
  const total = entries.length;
  const withLevel = entries.filter(e => e.fields.hiloLevel !== undefined);
  const avg = withLevel.length
    ? (withLevel.reduce((s, e) => s + (parseInt(e.fields.hiloLevel) || 0), 0) / withLevel.length).toFixed(1)
    : null;
  const levelCounts = {};
  HILO_LEVELS.forEach(l => { levelCounts[l.value] = 0; });
  entries.forEach(e => {
    const v = parseInt(e.fields.hiloLevel ?? 3);
    if (v >= 0 && v <= 7) levelCounts[v] = (levelCounts[v] || 0) + 1;
  });
  const maxCount = Math.max(...Object.values(levelCounts), 1);
  const highs = entries.filter(e => parseInt(e.fields.hiloLevel ?? 3) >= 5).length;
  const lows  = entries.filter(e => parseInt(e.fields.hiloLevel ?? 3) <= 2).length;

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 20 }}>
        {[
          { label: "Total Entries", value: total, icon: "🌊" },
          { label: "High Days (≥5)", value: highs, icon: "⬆️" },
          { label: "Low Days (≤2)", value: lows, icon: "⬇️" },
        ].map(s => (
          <div key={s.label} style={{
            background: "rgba(255,255,255,0.03)", border: `1px solid ${color}33`,
            borderRadius: 12, padding: "14px 10px", textAlign: "center"
          }}>
            <div style={{ fontSize: 22, marginBottom: 6 }}>{s.icon}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {avg && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20, marginBottom: 16, textAlign: "center" }}>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.08em" }}>Average Happiness Score</div>
          <div style={{ fontSize: 42, fontWeight: 900, color }}>{avg}</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.35)" }}>out of 7</div>
          <div style={{ height: 8, background: "rgba(255,255,255,0.07)", borderRadius: 4, marginTop: 14, overflow: "hidden" }}>
            <div style={{
              height: "100%", borderRadius: 4,
              width: `${(parseFloat(avg) / 7) * 100}%`,
              background: parseFloat(avg) >= 5 ? "linear-gradient(90deg,#4ade80,#22d3ee)" : parseFloat(avg) <= 2 ? "linear-gradient(90deg,#f87171,#fb923c)" : "linear-gradient(90deg,#f59e0b,#fbbf24)"
            }} />
          </div>
        </div>
      )}

      {total > 0 && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 14 }}>📊 Happiness Distribution</div>
          {HILO_LEVELS.map(l => {
            const count = levelCounts[l.value] || 0;
            const barW = (count / maxCount) * 100;
            const barColor = l.value >= 5 ? "#4ade80" : l.value <= 2 ? "#f87171" : "#f59e0b";
            return (
              <div key={l.value} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 18, width: 24, flexShrink: 0 }}>{l.emoji}</span>
                <div style={{ flex: 1, height: 26, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden", position: "relative" }}>
                  <div style={{ height: "100%", borderRadius: 6, width: `${barW}%`, background: barColor, transition: "width 0.4s ease" }} />
                  {count > 0 && (
                    <span style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", fontSize: 11, fontWeight: 700,
                      color: barW > 35 ? "#0f0e17" : "rgba(255,255,255,0.7)"
                    }}>{count}x</span>
                  )}
                </div>
                <div style={{ width: 20, fontSize: 11, color: "rgba(255,255,255,0.35)", textAlign: "right" }}>{l.value}</div>
              </div>
            );
          })}
        </div>
      )}

      {total === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
          No entries yet. Start logging your highs and lows! 🌊
        </div>
      )}
    </div>
  );
}

// ── Skills Custom Form ───────────────────────────────────────────────────────
function SkillsLogForm({ form, setForm, color }) {
  const photoRef = useRef(null);
  function set(key, val) { setForm(p => ({ ...p, [key]: val })); }

  function handlePhotos(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const existing = form.skillPhotos || [];
    let loaded = 0;
    const newPhotos = [];
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        newPhotos.push({ name: file.name, dataUrl: ev.target.result });
        loaded++;
        if (loaded === files.length) set("skillPhotos", [...existing, ...newPhotos]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  }

  function removePhoto(idx) {
    set("skillPhotos", (form.skillPhotos || []).filter((_, i) => i !== idx));
  }

  return (
    <div>
      {/* Skill / Topic */}
      <FormRow label="💡 Skill / Topic" color={color}>
        <input value={form.skill || ""} onChange={e => set("skill", e.target.value)}
          placeholder="e.g. AI, Python, Guitar, Cooking..."
          style={inputStyle} />
      </FormRow>

      {/* Duration in days */}
      <FormRow label="📅 Days Spent" color={color}>
        <input type="number" min="0" value={form.skillDays || ""}
          onChange={e => set("skillDays", e.target.value)}
          placeholder="e.g. 1, 3, 7..."
          style={inputStyle} />
      </FormRow>

      {/* Learning points */}
      <FormRow label="📚 Learning Points" color={color}>
        <textarea value={form.learned || ""} onChange={e => set("learned", e.target.value)}
          placeholder="What did you learn or practise?"
          rows={3} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.6 }} />
      </FormRow>

      {/* Photo upload */}
      <FormRow label="📷 Photos" color={color}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          <button onClick={() => photoRef.current?.click()} style={{
            padding: "10px", borderRadius: 10,
            border: `2px dashed ${color}55`, background: color + "0a",
            color, cursor: "pointer", fontSize: 12, fontWeight: 600,
          }}>📁 Upload File</button>
          <button onClick={() => set("showSkillUrlInput", !form.showSkillUrlInput)} style={{
            padding: "10px", borderRadius: 10,
            border: `2px dashed ${color}55`, background: color + "0a",
            color, cursor: "pointer", fontSize: 12, fontWeight: 600,
          }}>🔗 Add by URL</button>
        </div>
        <input ref={photoRef} type="file" accept="image/*" multiple onChange={handlePhotos}
          style={{ display: "none" }} />

        {form.showSkillUrlInput && (
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input value={form._skillUrlInput || ""}
              onChange={e => set("_skillUrlInput", e.target.value)}
              placeholder="Paste direct image URL..."
              style={{ ...inputStyle, flex: 1 }}
              onKeyDown={e => {
                if (e.key === "Enter" && form._skillUrlInput?.trim()) {
                  const url = form._skillUrlInput.trim();
                  set("skillPhotos", [...(form.skillPhotos || []), { name: url, dataUrl: url, isUrl: true }]);
                  set("_skillUrlInput", ""); set("showSkillUrlInput", false);
                }
              }} />
            <button onClick={() => {
              if (form._skillUrlInput?.trim()) {
                const url = form._skillUrlInput.trim();
                set("skillPhotos", [...(form.skillPhotos || []), { name: url, dataUrl: url, isUrl: true }]);
                set("_skillUrlInput", ""); set("showSkillUrlInput", false);
              }
            }} style={{ ...inputStyle, width: "auto", padding: "10px 14px", cursor: "pointer", color, fontWeight: 700, background: color + "22", border: `1px solid ${color}55` }}>Add</button>
          </div>
        )}

        <PhotoManager
          photos={form.skillPhotos || []}
          onRemove={idx => removePhoto(idx)}
          onClearAll={updated => set("skillPhotos", updated)}
        />
      </FormRow>
    </div>
  );
}

// ── Skills History View ───────────────────────────────────────────────────────
function SkillsHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedSkill, setSelectedSkill] = useState("");

  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const availableSkills = [...new Set(entries.map(e => e.fields.skill).filter(Boolean))];
  const firstDate = availableDates[0] || "";
  const firstSkill = availableSkills[0] || "";

  const filtered = filterMode === "date"
    ? entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate))
    : entries.filter(e => e.fields.skill === (selectedSkill || firstSkill));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start logging your learning! 🧠
      </div>
    );
  }

  return (
    <div>
      {/* Filter toggle */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["skill", "💡 By Topic"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {/* Date dropdown */}
      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a date</div>
          <select value={selectedDate || firstDate} onChange={e => setSelectedDate(e.target.value)} style={selectStyle}>
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Skill/Topic dropdown */}
      {filterMode === "skill" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a topic</div>
          <select
            value={selectedSkill || firstSkill}
            onChange={e => setSelectedSkill(e.target.value)}
            style={selectStyle}
          >
            {availableSkills.map(s => (
              <option key={s} value={s}>💡 {s}</option>
            ))}
          </select>
        </div>
      )}

      {/* Results header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{filtered.length} {filtered.length === 1 ? "entry" : "entries"} found</div>
        {filterMode === "skill" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>💡 {selectedSkill || firstSkill}</div>
        )}
        {filterMode === "date" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>No entries for this selection.</div>
      )}

      {filtered.map(entry => {
        const f = entry.fields;
        return (
          <div key={entry.id} style={{
            background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
            borderRadius: 14, overflow: "hidden", marginBottom: 12,
            borderLeft: `3px solid ${cat.color}`
          }}>
            {/* Photo strip if present */}
            {(f.skillPhotos || []).length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(f.skillPhotos.length, 3)}, 1fr)`, gap: 2 }}>
                {f.skillPhotos.slice(0, 3).map((photo, idx) => (
                  <div key={idx} style={{ position: "relative" }}>
                    <img src={photo.dataUrl} alt="" style={{ width: "100%", height: "auto", maxHeight: 180, objectFit: "contain", display: "block", background: "rgba(0,0,0,0.4)" }}
                      onError={e => { e.target.style.display = "none"; }} />
                  </div>
                ))}
              </div>
            )}
            <div style={{ padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{formatDate(entry.date)}</div>
                <DeleteButton onConfirm={() => onDelete(entry.id)} />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: f.learned ? 10 : 0 }}>
                {f.skill && filterMode !== "skill" && <GameBadge label="💡 Topic" value={f.skill} color={cat.color} />}
                {f.skillDays && <GameBadge label="📅 Days" value={`${f.skillDays} day${f.skillDays > 1 ? "s" : ""}`} color={cat.color} />}
                {(f.skillPhotos || []).length > 0 && <GameBadge label="📷" value={`${f.skillPhotos.length} photo${f.skillPhotos.length > 1 ? "s" : ""}`} color={cat.color} />}
              </div>
              {f.learned && (
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", lineHeight: 1.6, borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: 10 }}>
                  <span style={{ fontSize: 10, color: cat.color, textTransform: "uppercase", letterSpacing: "0.08em", display: "block", marginBottom: 4 }}>📚 Learning Points</span>
                  {f.learned}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Exercise Custom Form ─────────────────────────────────────────────────────
const EXERCISE_TYPES = ["Jog", "Hike", "Swim", "Gym", "HIIT", "Cycle", "Pilates", "Stairs"];
const EXERCISE_ICONS = { Jog: "🏃", Hike: "🥾", Swim: "🏊", Gym: "🏋️", HIIT: "🔥", Cycle: "🚴", Pilates: "🧘", Stairs: "🪜" };

function ExerciseLogForm({ form, setForm, color }) {
  const ex = form.exerciseType || "";
  const photoRef = useRef(null);
  function set(key, val) { setForm(p => ({ ...p, [key]: val })); }

  function handlePhotos(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const existing = form.exPhotos || [];
    let loaded = 0; const newPhotos = [];
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        newPhotos.push({ name: file.name, dataUrl: ev.target.result });
        loaded++;
        if (loaded === files.length) set("exPhotos", [...existing, ...newPhotos]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  }

  return (
    <div>
      {/* Exercise type dropdown */}
      <FormRow label="🏃 Type of Exercise" color={color}>
        <select
          value={ex}
          onChange={e => setForm(p => ({ ...p, exerciseType: e.target.value, laps: "", floors: "" }))}
          style={selectStyle}
        >
          <option value="">— Select exercise —</option>
          {EXERCISE_TYPES.map(t => (
            <option key={t} value={t}>{EXERCISE_ICONS[t]} {t}</option>
          ))}
        </select>
      </FormRow>

      {ex && (
        <>
          {/* Duration */}
          <FormRow label="⏱️ Duration" color={color}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.06em" }}>Minutes</div>
                <input type="number" min="0" max="999" value={form.durationMins || ""}
                  onChange={e => set("durationMins", e.target.value)}
                  placeholder="e.g. 45" style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.06em" }}>Seconds</div>
                <input type="number" min="0" max="59" value={form.durationSecs || ""}
                  onChange={e => set("durationSecs", e.target.value)}
                  placeholder="e.g. 30" style={inputStyle} />
              </div>
            </div>
          </FormRow>

          {/* Swim-only: laps */}
          {ex === "Swim" && (
            <FormRow label="🏊 Number of Laps" color={color}>
              <input type="number" min="0" value={form.laps || ""}
                onChange={e => set("laps", e.target.value)}
                placeholder="e.g. 20" style={inputStyle} />
            </FormRow>
          )}

          {/* Stairs-only: floors */}
          {ex === "Stairs" && (
            <FormRow label="🪜 Number of Floors Climbed" color={color}>
              <input type="number" min="0" value={form.floors || ""}
                onChange={e => set("floors", e.target.value)}
                placeholder="e.g. 10, 25..." style={inputStyle} />
            </FormRow>
          )}

          {/* Note */}
          <FormRow label="📝 Notes" color={color}>
            <textarea value={form.exNote || ""}
              onChange={e => set("exNote", e.target.value)}
              placeholder="Any remarks — how you felt, distance covered, personal bests..."
              rows={3}
              style={{ ...inputStyle, resize: "vertical", lineHeight: 1.6 }} />
          </FormRow>

          {/* Photo upload */}
          <FormRow label="📷 Photos" color={color}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
              <button onClick={() => photoRef.current?.click()} style={{
                padding: "10px", borderRadius: 10, border: `2px dashed ${color}55`,
                background: color + "0a", color, cursor: "pointer", fontSize: 12, fontWeight: 600,
              }}>📁 Upload File</button>
              <button onClick={() => set("showExUrlInput", !form.showExUrlInput)} style={{
                padding: "10px", borderRadius: 10, border: `2px dashed ${color}55`,
                background: color + "0a", color, cursor: "pointer", fontSize: 12, fontWeight: 600,
              }}>🔗 Add by URL</button>
            </div>
            <input ref={photoRef} type="file" accept="image/*" multiple onChange={handlePhotos} style={{ display: "none" }} />
            {form.showExUrlInput && (
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                <input value={form._exUrlInput || ""} onChange={e => set("_exUrlInput", e.target.value)}
                  placeholder="Paste direct image URL..." style={{ ...inputStyle, flex: 1 }}
                  onKeyDown={e => {
                    if (e.key === "Enter" && form._exUrlInput?.trim()) {
                      const url = form._exUrlInput.trim();
                      set("exPhotos", [...(form.exPhotos || []), { name: url, dataUrl: url, isUrl: true }]);
                      set("_exUrlInput", ""); set("showExUrlInput", false);
                    }
                  }} />
                <button onClick={() => {
                  if (form._exUrlInput?.trim()) {
                    const url = form._exUrlInput.trim();
                    set("exPhotos", [...(form.exPhotos || []), { name: url, dataUrl: url, isUrl: true }]);
                    set("_exUrlInput", ""); set("showExUrlInput", false);
                  }
                }} style={{ ...inputStyle, width: "auto", padding: "10px 14px", cursor: "pointer", color, fontWeight: 700, background: color + "22", border: `1px solid ${color}55` }}>Add</button>
              </div>
            )}
            <PhotoManager
              photos={form.exPhotos || []}
              onRemove={idx => set("exPhotos", (form.exPhotos || []).filter((_, i) => i !== idx))}
              onClearAll={updated => set("exPhotos", updated)}
            />
          </FormRow>
        </>
      )}
    </div>
  );
}

// ── Exercise History View ─────────────────────────────────────────────────────
function ExerciseHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedType, setSelectedType] = useState("");

  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const availableTypes = [...new Set(entries.map(e => e.fields.exerciseType).filter(Boolean))];

  const firstDate = availableDates[0] || "";
  const firstType = availableTypes[0] || "";

  const filtered = filterMode === "date"
    ? entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate))
    : entries.filter(e => e.fields.exerciseType === (selectedType || firstType));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start logging your workouts! 🏃
      </div>
    );
  }

  return (
    <div>
      {/* Filter mode toggle */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["type", "🏃 By Exercise"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {/* Date dropdown */}
      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a date</div>
          <select
            value={selectedDate || firstDate}
            onChange={e => setSelectedDate(e.target.value)}
            style={selectStyle}
          >
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Exercise type pills */}
      {filterMode === "type" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select exercise type</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {availableTypes.map(t => {
              const active = (selectedType || firstType) === t;
              return (
                <button key={t} onClick={() => setSelectedType(t)} style={{
                  padding: "8px 16px", borderRadius: 20, border: "1px solid",
                  borderColor: active ? cat.color : "rgba(255,255,255,0.1)",
                  background: active ? cat.color + "33" : "rgba(255,255,255,0.03)",
                  color: active ? cat.color : "rgba(255,255,255,0.45)",
                  cursor: "pointer", fontSize: 13, fontWeight: active ? 700 : 400, transition: "all 0.15s"
                }}>
                  {EXERCISE_ICONS[t] || "🏃"} {t}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Results header */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)"
      }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          {filtered.length} {filtered.length === 1 ? "entry" : "entries"} found
        </div>
        {filterMode === "date" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
        {filterMode === "type" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {EXERCISE_ICONS[selectedType || firstType]} {selectedType || firstType} history
          </div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>
          No entries for this selection.
        </div>
      )}

      {filtered.map(entry => (
        <ExerciseEntryCard key={entry.id} entry={entry} cat={cat} onDelete={onDelete} hideType={filterMode === "type"} />
      ))}
    </div>
  );
}

function ExerciseEntryCard({ entry, cat, onDelete, hideType = false }) {
  const f = entry.fields;
  const hasDuration = f.durationMins || f.durationSecs;
  return (
    <div style={{
      background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
      borderRadius: 14, overflow: "hidden", marginBottom: 10,
      borderLeft: `3px solid ${cat.color}`
    }}>
      {/* Photo strip */}
      {(f.exPhotos || []).length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(f.exPhotos.length, 3)}, 1fr)`, gap: 2 }}>
          {f.exPhotos.slice(0, 3).map((photo, idx) => (
            <img key={idx} src={photo.dataUrl} alt=""
              style={{ width: "100%", height: "auto", maxHeight: 180, objectFit: "contain", display: "block", background: "rgba(0,0,0,0.4)" }}
              onError={e => { e.target.style.display = "none"; }} />
          ))}
        </div>
      )}
      <div style={{ padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 10 }}>{formatDate(entry.date)}</div>
          <DeleteButton onConfirm={() => onDelete(entry.id)} />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {f.exerciseType && !hideType && <GameBadge label="Exercise" value={`${EXERCISE_ICONS[f.exerciseType] || ""} ${f.exerciseType}`} color={cat.color} />}
          {hasDuration && <GameBadge label="Duration" value={`${f.durationMins || "0"}m ${f.durationSecs || "0"}s`} color={cat.color} />}
          {f.laps && <GameBadge label="🏊 Laps" value={f.laps} color={cat.color} />}
          {f.floors && <GameBadge label="🪜 Floors" value={f.floors} color={cat.color} />}
          {(f.exPhotos || []).length > 0 && <GameBadge label="📷" value={`${f.exPhotos.length} photo${f.exPhotos.length > 1 ? "s" : ""}`} color={cat.color} />}
          {f.exNote && (
            <div style={{ width: "100%", marginTop: 4 }}>
              <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 3 }}>📝 Notes</div>
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", lineHeight: 1.5 }}>{f.exNote}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Games Custom Form ────────────────────────────────────────────────────────
const GAME_TYPES = ["Wordle", "Sudoku", "Domino"];
const FEELINGS = ["🌙 Over the Moon", "😊 Good", "😐 So-So", "😞 Upset"];
const MOVES = ["1", "2", "3", "4", "5", "6"];

function GamesLogForm({ form, setForm, color }) {
  const game = form.gameType || "";
  const status = form.status || "";

  function set(key, val) { setForm(p => ({ ...p, [key]: val })); }

  return (
    <div>
      {/* Game type */}
      <FormRow label="🕹️ Game Type" color={color}>
        <select value={game} onChange={e => { setForm(p => ({ ...p, gameType: e.target.value, status: "", moves: "", inputWord: "", answer: "", source: "", feeling: "" })); }} style={selectStyle}>
          <option value="">— Select a game —</option>
          {GAME_TYPES.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
      </FormRow>

      {game === "Wordle" && (
        <>
          <FormRow label="🔤 Input Word" color={color}>
            <input value={form.inputWord || ""} onChange={e => set("inputWord", e.target.value.toUpperCase())}
              placeholder="e.g. CRANE" maxLength={5}
              style={{ ...inputStyle, letterSpacing: "0.2em", fontWeight: 700, textTransform: "uppercase" }} />
          </FormRow>

          <FormRow label="✅ Answer" color={color}>
            <input value={form.answer || ""} onChange={e => set("answer", e.target.value.toUpperCase())}
              placeholder="e.g. BLOOM" maxLength={5}
              style={{ ...inputStyle, letterSpacing: "0.2em", fontWeight: 700, textTransform: "uppercase" }} />
          </FormRow>

          <FormRow label="📖 Source" color={color}>
            <input value={form.source || ""} onChange={e => set("source", e.target.value)}
              placeholder="e.g. NYT Wordle, Wordle website, friend" style={inputStyle} />
          </FormRow>

          <FormRow label="🏆 Result" color={color}>
            <div style={{ display: "flex", gap: 10 }}>
              {["Success", "Fail"].map(s => (
                <button key={s} onClick={() => set("status", s)} style={{
                  flex: 1, padding: "10px", borderRadius: 8, border: `1px solid`,
                  borderColor: status === s ? color : "rgba(255,255,255,0.12)",
                  background: status === s ? color + "33" : "rgba(255,255,255,0.04)",
                  color: status === s ? color : "rgba(255,255,255,0.5)",
                  cursor: "pointer", fontWeight: status === s ? 700 : 400, fontSize: 14,
                  transition: "all 0.15s"
                }}>
                  {s === "Success" ? "✅ Success" : "❌ Fail"}
                </button>
              ))}
            </div>
          </FormRow>

          {status === "Success" && (
            <div>
              <FormRow label="🔢 Moves to Solve *" color={color}>
                <select value={form.moves || ""} onChange={e => set("moves", e.target.value)} style={{
                  ...selectStyle,
                  borderColor: !form.moves ? "rgba(248,113,113,0.5)" : "rgba(255,255,255,0.1)",
                  boxShadow: !form.moves ? "0 0 0 1px rgba(248,113,113,0.3)" : "none"
                }}>
                  <option value="">— Select number of attempts —</option>
                  {MOVES.map(m => <option key={m} value={m}>{m} {m === "1" ? "attempt 🤯" : "attempts"}</option>)}
                </select>
              </FormRow>
              {!form.moves && (
                <div style={{ marginTop: -10, marginBottom: 10, fontSize: 11, color: "#f87171" }}>
                  ⚠️ Required — please select the number of attempts
                </div>
              )}
            </div>
          )}
        </>
      )}

      {game === "Sudoku" && (
        <>
          <FormRow label="🏆 Result" color={color}>
            <div style={{ display: "flex", gap: 10 }}>
              {["Success", "Fail"].map(s => (
                <button key={s} onClick={() => set("status", s)} style={{
                  flex: 1, padding: "10px", borderRadius: 8, border: "1px solid",
                  borderColor: status === s ? color : "rgba(255,255,255,0.12)",
                  background: status === s ? color + "33" : "rgba(255,255,255,0.04)",
                  color: status === s ? color : "rgba(255,255,255,0.5)",
                  cursor: "pointer", fontWeight: status === s ? 700 : 400, fontSize: 14,
                  transition: "all 0.15s"
                }}>
                  {s === "Success" ? "✅ Solved" : "❌ Did not finish"}
                </button>
              ))}
            </div>
          </FormRow>
          <FormRow label="⏱️ Duration Taken" color={color}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.06em" }}>Minutes</div>
                <input type="number" min="0" max="999" value={form.timeMins || ""} onChange={e => set("timeMins", e.target.value)}
                  placeholder="e.g. 8" style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.06em" }}>Seconds</div>
                <input type="number" min="0" max="59" value={form.timeSecs || ""} onChange={e => set("timeSecs", e.target.value)}
                  placeholder="e.g. 45" style={inputStyle} />
              </div>
            </div>
          </FormRow>
          <FormRow label="📝 Notes" color={color}>
            <input value={form.source || ""} onChange={e => set("source", e.target.value)}
              placeholder="e.g. Easy grid, tricky corners..." style={inputStyle} />
          </FormRow>
        </>
      )}

      {game === "Domino" && (
        <>
          <FormRow label="🎯 Difficulty Level" color={color}>
            <div style={{ display: "flex", gap: 8 }}>
              {[["🟢", "Easy"], ["🟡", "Intermediate"], ["🔴", "Difficult"]].map(([icon, level]) => (
                <button key={level} onClick={() => set("difficulty", level)} style={{
                  flex: 1, padding: "10px 6px", borderRadius: 8, border: "1px solid",
                  borderColor: form.difficulty === level ? color : "rgba(255,255,255,0.12)",
                  background: form.difficulty === level ? color + "33" : "rgba(255,255,255,0.04)",
                  color: form.difficulty === level ? color : "rgba(255,255,255,0.5)",
                  cursor: "pointer", fontWeight: form.difficulty === level ? 700 : 400, fontSize: 13,
                  transition: "all 0.15s"
                }}>{icon} {level}</button>
              ))}
            </div>
          </FormRow>

          <FormRow label="🏆 Result" color={color}>
            <div style={{ display: "flex", gap: 10 }}>
              {["Success", "Fail"].map(s => (
                <button key={s} onClick={() => set("status", s)} style={{
                  flex: 1, padding: "10px", borderRadius: 8, border: "1px solid",
                  borderColor: status === s ? color : "rgba(255,255,255,0.12)",
                  background: status === s ? color + "33" : "rgba(255,255,255,0.04)",
                  color: status === s ? color : "rgba(255,255,255,0.5)",
                  cursor: "pointer", fontWeight: status === s ? 700 : 400, fontSize: 14,
                  transition: "all 0.15s"
                }}>
                  {s === "Success" ? "🏅 Won" : "❌ Lost"}
                </button>
              ))}
            </div>
          </FormRow>

          <FormRow label="⏱️ Time Taken" color={color}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.06em" }}>Minutes</div>
                <input type="number" min="0" max="999" value={form.timeMins || ""} onChange={e => set("timeMins", e.target.value)}
                  placeholder="e.g. 12" style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginBottom: 5, textTransform: "uppercase", letterSpacing: "0.06em" }}>Seconds</div>
                <input type="number" min="0" max="59" value={form.timeSecs || ""} onChange={e => set("timeSecs", e.target.value)}
                  placeholder="e.g. 30" style={inputStyle} />
              </div>
            </div>
          </FormRow>

          <FormRow label="📝 Notes" color={color}>
            <input value={form.source || ""} onChange={e => set("source", e.target.value)}
              placeholder="e.g. Beat 3 players, final tile lucky..." style={inputStyle} />
          </FormRow>
        </>
      )}

      {/* Feeling — shown for all game types once one is selected */}
      {game && (
        <FormRow label="💭 How do you feel about the result?" color={color}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {FEELINGS.map(f => (
              <button key={f} onClick={() => set("feeling", f)} style={{
                padding: "8px 12px", borderRadius: 8, border: "1px solid",
                borderColor: form.feeling === f ? color : "rgba(255,255,255,0.12)",
                background: form.feeling === f ? color + "33" : "rgba(255,255,255,0.04)",
                color: form.feeling === f ? color : "rgba(255,255,255,0.5)",
                cursor: "pointer", fontWeight: form.feeling === f ? 700 : 400, fontSize: 13,
                transition: "all 0.15s", textAlign: "left"
              }}>{f}</button>
            ))}
          </div>
        </FormRow>
      )}
    </div>
  );
}

function FormRow({ label, color, children }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <label style={{ display: "block", fontSize: 11, color, marginBottom: 7, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>
        {label}
      </label>
      {children}
    </div>
  );
}

const selectStyle = {
  width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: 8, color: "#fffffe", padding: "10px 12px", fontSize: 14,
  outline: "none", boxSizing: "border-box", fontFamily: "inherit", cursor: "pointer",
  colorScheme: "dark",
};

// ── Skills Stats View ────────────────────────────────────────────────────────
function SkillsStatsView({ entries, color }) {
  const totalDays = entries.reduce((s, e) => s + (parseFloat(e.fields.skillDays) || 0), 0);
  const thisMonth = entries.filter(e => e.date.startsWith(getThisMonth())).length;

  const topicMap = {};
  entries.forEach(e => {
    const t = e.fields.skill;
    if (!t) return;
    if (!topicMap[t]) topicMap[t] = { count: 0, days: 0 };
    topicMap[t].count++;
    topicMap[t].days += parseFloat(e.fields.skillDays) || 0;
  });
  const topics = Object.entries(topicMap).sort((a, b) => b[1].days - a[1].days);
  const maxDays = topics.length ? topics[0][1].days : 1;

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Total Sessions", value: entries.length, icon: "🧠" },
          { label: "Total Days", value: totalDays, icon: "📅" },
          { label: "This Month", value: thisMonth, icon: "📆" },
        ].map(s => (
          <div key={s.label} style={{
            background: "rgba(255,255,255,0.03)", border: `1px solid ${color}33`,
            borderRadius: 12, padding: "14px 10px", textAlign: "center"
          }}>
            <div style={{ fontSize: 24, marginBottom: 6 }}>{s.icon}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {topics.length > 0 && (
        <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 14, padding: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 14 }}>📊 Days by Topic</div>
          {topics.map(([topic, data]) => (
            <div key={topic} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <div style={{ width: 16, fontSize: 14, flexShrink: 0 }}>💡</div>
              <div style={{ width: 90, fontSize: 12, color: "rgba(255,255,255,0.6)", flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{topic}</div>
              <div style={{ flex: 1, height: 28, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden", position: "relative" }}>
                <div style={{
                  height: "100%", borderRadius: 6,
                  width: `${(data.days / maxDays) * 100}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}88)`,
                  transition: "width 0.4s ease"
                }} />
                <span style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", fontSize: 11, fontWeight: 700,
                  color: (data.days / maxDays) > 0.35 ? "#0f0e17" : "rgba(255,255,255,0.7)"
                }}>{data.days} day{data.days !== 1 ? "s" : ""}</span>
              </div>
              <div style={{ width: 36, fontSize: 11, color: "rgba(255,255,255,0.35)", textAlign: "right", flexShrink: 0 }}>{data.count}x</div>
            </div>
          ))}
        </div>
      )}

      {entries.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
          No skill entries yet. Start logging your learning! 🧠
        </div>
      )}
    </div>
  );
}

// ── Exercise Stats View ──────────────────────────────────────────────────────
function ExerciseStatsView({ entries, color }) {
  function toSecs(e) {
    return (parseInt(e.fields.durationMins || 0) * 60) + parseInt(e.fields.durationSecs || 0);
  }
  function fmtTime(secs) {
    if (!secs) return "—";
    const m = Math.floor(secs / 60), s = Math.round(secs % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  const typeCounts = {};
  EXERCISE_TYPES.forEach(t => { typeCounts[t] = 0; });
  entries.forEach(e => { if (e.fields.exerciseType) typeCounts[e.fields.exerciseType] = (typeCounts[e.fields.exerciseType] || 0) + 1; });
  const maxCount = Math.max(...Object.values(typeCounts), 1);

  const typeStats = EXERCISE_TYPES.map(t => {
    const typed = entries.filter(e => e.fields.exerciseType === t);
    const timed = typed.filter(e => e.fields.durationMins || e.fields.durationSecs);
    const avgSecs = timed.length ? timed.reduce((s, e) => s + toSecs(e), 0) / timed.length : null;
    const totalSecs = timed.reduce((s, e) => s + toSecs(e), 0);
    const totalLaps   = t === "Swim"   ? typed.reduce((s, e) => s + (parseInt(e.fields.laps)   || 0), 0) : null;
    const totalFloors = t === "Stairs" ? typed.reduce((s, e) => s + (parseInt(e.fields.floors) || 0), 0) : null;
    return { type: t, count: typed.length, avgSecs, totalSecs, totalLaps, totalFloors };
  }).filter(s => s.count > 0);

  const totalSessions = entries.length;
  const thisMonth = entries.filter(e => e.date.startsWith(getThisMonth())).length;
  const totalMins = Math.floor(entries.reduce((s, e) => s + toSecs(e), 0) / 60);

  return (
    <div>
      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 24 }}>
        {[
          { label: "Total Sessions", value: totalSessions, icon: "🏃" },
          { label: "This Month", value: thisMonth, icon: "📅" },
          { label: "Total Mins", value: totalMins, icon: "⏱️" },
        ].map(s => (
          <div key={s.label} style={{
            background: "rgba(255,255,255,0.03)", border: `1px solid ${color}33`,
            borderRadius: 12, padding: "14px 10px", textAlign: "center"
          }}>
            <div style={{ fontSize: 24, marginBottom: 6 }}>{s.icon}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color }}>{s.value}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)", marginTop: 3 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Sessions by exercise type — bar chart */}
      {typeStats.length > 0 && (
        <div style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 14, padding: 20, marginBottom: 16
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 14 }}>📊 Sessions by Exercise</div>
          {typeStats.map(s => (
            <div key={s.type} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              <div style={{ width: 28, fontSize: 16, textAlign: "center", flexShrink: 0 }}>{EXERCISE_ICONS[s.type]}</div>
              <div style={{ width: 60, fontSize: 12, color: "rgba(255,255,255,0.6)", flexShrink: 0 }}>{s.type}</div>
              <div style={{ flex: 1, height: 28, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden", position: "relative" }}>
                <div style={{
                  height: "100%", borderRadius: 6,
                  width: `${(s.count / maxCount) * 100}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}99)`,
                  transition: "width 0.4s ease"
                }} />
                <span style={{
                  position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)",
                  fontSize: 12, fontWeight: 700,
                  color: (s.count / maxCount) > 0.35 ? "#0f0e17" : "rgba(255,255,255,0.7)"
                }}>{s.count} session{s.count !== 1 ? "s" : ""}</span>
              </div>
              <div style={{ width: 48, fontSize: 11, color: "rgba(255,255,255,0.35)", textAlign: "right", flexShrink: 0 }}>
                {fmtTime(s.avgSecs)} avg
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Per-exercise detail cards */}
      {typeStats.length > 0 && (
        <div style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 14, padding: 20, marginBottom: 16
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color, marginBottom: 14 }}>⏱️ Average Duration per Exercise</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
            {typeStats.map(s => (
              <div key={s.type} style={{
                background: `${color}11`, border: `1px solid ${color}33`,
                borderRadius: 10, padding: "14px 12px", textAlign: "center"
              }}>
                <div style={{ fontSize: 22, marginBottom: 6 }}>{EXERCISE_ICONS[s.type]}</div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 4 }}>{s.type}</div>
                <div style={{ fontSize: 20, fontWeight: 800, color }}>{fmtTime(s.avgSecs)}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", marginTop: 3 }}>avg · {s.count} session{s.count !== 1 ? "s" : ""}</div>
                {s.totalLaps !== null && s.totalLaps > 0 && (
                  <div style={{ fontSize: 11, color, marginTop: 6, fontWeight: 600 }}>🏊 {s.totalLaps} laps total</div>
                )}
                {s.totalFloors !== null && s.totalFloors > 0 && (
                  <div style={{ fontSize: 11, color, marginTop: 6, fontWeight: 600 }}>🪜 {s.totalFloors} floors total</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {entries.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
          No exercise entries yet. Start logging your workouts! 💪
        </div>
      )}
    </div>
  );
}

// ── Games Stats View ─────────────────────────────────────────────────────────
function GamesStatsView({ entries, color }) {
  const wordleEntries = entries.filter(e => e.fields.gameType === "Wordle");
  const dominoEntries = entries.filter(e => e.fields.gameType === "Domino");
  const sudokuEntries = entries.filter(e => e.fields.gameType === "Sudoku");

  // Wordle attempt breakdown
  const wordleSuccess = wordleEntries.filter(e => e.fields.status === "Success");
  const wordleFail    = wordleEntries.filter(e => e.fields.status === "Fail");
  const attemptCounts = {};
  for (let i = 1; i <= 6; i++) attemptCounts[i] = 0;
  wordleSuccess.forEach(e => {
    const m = parseInt(e.fields.moves);
    if (m >= 1 && m <= 6) attemptCounts[m]++;
  });
  const maxAttemptCount = Math.max(...Object.values(attemptCounts), 1);

  // Domino avg time per difficulty
  const dominoLevels = ["Easy", "Intermediate", "Difficult"];
  const dominoAvg = {};
  dominoLevels.forEach(level => {
    const lvlEntries = dominoEntries.filter(e => e.fields.difficulty === level);
    const withTime = lvlEntries.filter(e => e.fields.timeMins || e.fields.timeSecs);
    if (withTime.length === 0) { dominoAvg[level] = null; return; }
    const totalSecs = withTime.reduce((sum, e) => {
      return sum + (parseInt(e.fields.timeMins || 0) * 60) + parseInt(e.fields.timeSecs || 0);
    }, 0);
    dominoAvg[level] = totalSecs / withTime.length;
  });

  // Sudoku avg time
  const sudokuWithTime = sudokuEntries.filter(e => e.fields.timeMins || e.fields.timeSecs);
  const sudokuAvgSecs = sudokuWithTime.length > 0
    ? sudokuWithTime.reduce((sum, e) => sum + (parseInt(e.fields.timeMins || 0) * 60) + parseInt(e.fields.timeSecs || 0), 0) / sudokuWithTime.length
    : null;

  function fmtTime(secs) {
    if (secs === null) return "—";
    const m = Math.floor(secs / 60);
    const s = Math.round(secs % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  }

  const levelColors = { Easy: "#4ade80", Intermediate: "#f59e0b", Difficult: "#f87171" };
  const levelIcons  = { Easy: "🟢", Intermediate: "🟡", Difficult: "🔴" };

  return (
    <div>
      {/* ── Overall plays summary ── */}
      <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 12 }}>
        Games Played
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 28 }}>
        {[
          { label: "Wordle", icon: "🔤", count: wordleEntries.length, color: "#c084fc" },
          { label: "Sudoku", icon: "🔢", count: sudokuEntries.length, color: "#38bdf8" },
          { label: "Domino", icon: "🁣", count: dominoEntries.length, color: "#fb923c" },
        ].map(g => (
          <div key={g.label} style={{
            background: "rgba(255,255,255,0.03)", border: `1px solid ${g.color}33`,
            borderRadius: 12, padding: "16px 12px", textAlign: "center"
          }}>
            <div style={{ fontSize: 26, marginBottom: 6 }}>{g.icon}</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: g.color }}>{g.count}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", marginTop: 4 }}>{g.label}</div>
          </div>
        ))}
      </div>

      {/* ── Wordle breakdown ── */}
      {wordleEntries.length > 0 && (
        <div style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 14, padding: 20, marginBottom: 16
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#c084fc", marginBottom: 4 }}>🔤 Wordle Breakdown</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginBottom: 16 }}>
            {wordleEntries.length} played · {wordleSuccess.length} solved · {wordleFail.length} failed
          </div>

          {/* Success/Fail bar */}
          {wordleEntries.length > 0 && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.4)", marginBottom: 6 }}>
                <span>✅ Success rate</span>
                <span>{Math.round((wordleSuccess.length / wordleEntries.length) * 100)}%</span>
              </div>
              <div style={{ height: 8, background: "rgba(255,255,255,0.08)", borderRadius: 8, overflow: "hidden" }}>
                <div style={{
                  height: "100%", borderRadius: 8,
                  width: `${(wordleSuccess.length / wordleEntries.length) * 100}%`,
                  background: "linear-gradient(90deg, #4ade80, #22d3ee)"
                }} />
              </div>
            </div>
          )}

          {/* Attempts chart */}
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Attempts to solve (successful games)
          </div>
          {[1,2,3,4,5,6].map(n => {
            const count = attemptCounts[n];
            const barW = maxAttemptCount > 0 ? (count / maxAttemptCount) * 100 : 0;
            return (
              <div key={n} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <div style={{ width: 24, fontSize: 12, color: "rgba(255,255,255,0.5)", textAlign: "right", flexShrink: 0 }}>{n}</div>
                <div style={{ flex: 1, height: 28, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden", position: "relative" }}>
                  <div style={{
                    height: "100%", borderRadius: 6,
                    width: `${barW}%`,
                    background: n <= 2 ? "#4ade80" : n <= 4 ? "#f59e0b" : "#f87171",
                    transition: "width 0.4s ease", minWidth: count > 0 ? 8 : 0
                  }} />
                  {count > 0 && (
                    <span style={{
                      position: "absolute", left: 8, top: "50%",
                      transform: "translateY(-50%)", fontSize: 12,
                      color: barW > 40 ? "#0f0e17" : "rgba(255,255,255,0.7)",
                      left: 8, fontWeight: 700
                    }}>{count}x</span>
                  )}
                </div>
                <div style={{ width: 28, fontSize: 11, color: "rgba(255,255,255,0.3)", flexShrink: 0 }}>
                  {count > 0 ? `${Math.round((count / wordleEntries.length) * 100)}%` : ""}
                </div>
              </div>
            );
          })}
          {wordleFail.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
              <div style={{ width: 24, fontSize: 12, color: "#f87171", textAlign: "right", flexShrink: 0 }}>✗</div>
              <div style={{ flex: 1, height: 28, background: "rgba(255,255,255,0.05)", borderRadius: 6, overflow: "hidden" }}>
                <div style={{
                  height: "100%", borderRadius: 6, background: "#f8717155",
                  width: `${Math.round((wordleFail.length / (wordleEntries.length || 1)) * 100)}%`
                }} />
              </div>
              <div style={{ width: 28, fontSize: 11, color: "#f87171", flexShrink: 0 }}>{wordleFail.length}x</div>
            </div>
          )}
        </div>
      )}

      {/* ── Domino breakdown ── */}
      {dominoEntries.length > 0 && (
        <div style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 14, padding: 20, marginBottom: 16
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#fb923c", marginBottom: 4 }}>🁣 Domino Breakdown</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginBottom: 16 }}>
            {dominoEntries.length} games played
          </div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Avg time by difficulty
          </div>
          {dominoLevels.map(level => {
            const lvlCount = dominoEntries.filter(e => e.fields.difficulty === level).length;
            const avg = dominoAvg[level];
            return (
              <div key={level} style={{
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "12px 14px", borderRadius: 10, marginBottom: 8,
                background: `${levelColors[level]}11`, border: `1px solid ${levelColors[level]}33`
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 16 }}>{levelIcons[level]}</span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: levelColors[level] }}>{level}</div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{lvlCount} game{lvlCount !== 1 ? "s" : ""}</div>
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: levelColors[level] }}>{fmtTime(avg)}</div>
                  <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)" }}>avg time</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Sudoku breakdown ── */}
      {sudokuEntries.length > 0 && (
        <div style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 14, padding: 20, marginBottom: 16
        }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#38bdf8", marginBottom: 4 }}>🔢 Sudoku Breakdown</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", marginBottom: 16 }}>
            {sudokuEntries.length} puzzles played · {sudokuEntries.filter(e => e.fields.status === "Success").length} solved
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div style={{
              background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.2)",
              borderRadius: 10, padding: 16, textAlign: "center"
            }}>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                ⏱️ Avg Duration
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: "#38bdf8" }}>{fmtTime(sudokuAvgSecs)}</div>
              {sudokuWithTime.length > 0 && (
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 4 }}>from {sudokuWithTime.length} timed game{sudokuWithTime.length !== 1 ? "s" : ""}</div>
              )}
            </div>
            <div style={{
              background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.2)",
              borderRadius: 10, padding: 16, textAlign: "center"
            }}>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                ✅ Success Rate
              </div>
              <div style={{ fontSize: 28, fontWeight: 800, color: "#38bdf8" }}>
                {Math.round((sudokuEntries.filter(e => e.fields.status === "Success").length / sudokuEntries.length) * 100)}%
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 4 }}>{sudokuEntries.filter(e => e.fields.status === "Success").length} of {sudokuEntries.length}</div>
            </div>
          </div>
        </div>
      )}

      {entries.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
          No game entries yet. Start logging to see your stats! 🎮
        </div>
      )}
    </div>
  );
}

// ── Delete Button with Confirmation ─────────────────────────────────────────
function DeleteButton({ onConfirm }) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Delete?</span>
        <button onClick={() => { onConfirm(); setConfirming(false); }} style={{
          background: "#dc2626", border: "none", borderRadius: 6,
          color: "#fff", cursor: "pointer", padding: "4px 10px",
          fontSize: 12, fontWeight: 700, transition: "all 0.15s"
        }}>Yes</button>
        <button onClick={() => setConfirming(false)} style={{
          background: "rgba(255,255,255,0.08)", border: "none", borderRadius: 6,
          color: "rgba(255,255,255,0.6)", cursor: "pointer", padding: "4px 10px",
          fontSize: 12, fontWeight: 700, transition: "all 0.15s"
        }}>No</button>
      </div>
    );
  }

  return (
    <button onClick={() => setConfirming(true)} style={{
      background: "rgba(220,38,38,0.12)", border: "1px solid rgba(220,38,38,0.35)",
      borderRadius: 7, color: "#f87171", cursor: "pointer",
      padding: "4px 10px", fontSize: 12, fontWeight: 600,
      display: "flex", alignItems: "center", gap: 4, transition: "all 0.15s"
    }}>
      🗑️ Delete
    </button>
  );
}

// ── Entry Card (shared) ───────────────────────────────────────────────────────
function EntryCard({ entry, cat, onDelete, hideGameType = false }) {
  return (
    <div style={{
      background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
      borderRadius: 12, padding: 16, marginBottom: 10,
      borderLeft: `3px solid ${cat.color}`
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 10 }}>{formatDate(entry.date)}</div>
        <DeleteButton onConfirm={() => onDelete(entry.id)} />
      </div>
      {cat.custom === "games" ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {entry.fields.gameType && !hideGameType && <GameBadge label="Game" value={entry.fields.gameType} color={cat.color} />}
          {entry.fields.inputWord && <GameBadge label="Input Word" value={entry.fields.inputWord} color={cat.color} />}
          {entry.fields.answer && <GameBadge label="Answer" value={entry.fields.answer} color={cat.color} />}
          {entry.fields.source && <GameBadge label="Source" value={entry.fields.source} color={cat.color} />}
          {entry.fields.difficulty && (
            <GameBadge label="Difficulty" value={entry.fields.difficulty}
              color={entry.fields.difficulty === "Easy" ? "#4ade80" : entry.fields.difficulty === "Intermediate" ? "#f59e0b" : "#f87171"} />
          )}
          {(entry.fields.timeMins || entry.fields.timeSecs) && (
            <GameBadge label="Time" value={`${entry.fields.timeMins || "0"}m ${entry.fields.timeSecs || "0"}s`} color={cat.color} />
          )}
          {entry.fields.status && (
            <GameBadge label="Result"
              value={entry.fields.status === "Success" ? "✅ Success" : "❌ Fail"}
              color={entry.fields.status === "Success" ? "#4ade80" : "#f87171"} />
          )}
          {entry.fields.moves && <GameBadge label="Attempts" value={entry.fields.moves} color={cat.color} />}
          {entry.fields.feeling && <GameBadge label="Feeling" value={entry.fields.feeling} color={cat.color} />}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 8 }}>
          {cat.fields.map(f => entry.fields[f.id] ? (
            <div key={f.id}>
              <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                {FIELD_ICONS[f.id] || "·"} {f.label}
              </div>
              <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2, wordBreak: "break-word" }}>
                {entry.fields[f.id]}
              </div>
            </div>
          ) : null)}
        </div>
      )}
    </div>
  );
}

// ── Inspiration History View (By Date or By Quote) ───────────────────────────
function InspirationHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [searchQuote, setSearchQuote] = useState("");

  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const firstDate = availableDates[0] || "";

  const filteredByDate = entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate));

  const filteredByQuote = searchQuote.trim().length > 0
    ? entries.filter(e =>
        (e.fields.quote || "").toLowerCase().includes(searchQuote.toLowerCase()) ||
        (e.fields.source || "").toLowerCase().includes(searchQuote.toLowerCase()) ||
        (e.fields.reflection || "").toLowerCase().includes(searchQuote.toLowerCase())
      )
    : entries;

  const filtered = filterMode === "date" ? filteredByDate : filteredByQuote;

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start logging your inspirations! ✨
      </div>
    );
  }

  return (
    <div>
      {/* Filter mode toggle */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["quote", "💬 By Quote"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {/* Date dropdown */}
      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
            Select a date
          </div>
          <select
            value={selectedDate || firstDate}
            onChange={e => setSelectedDate(e.target.value)}
            style={selectStyle}
          >
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Quote search */}
      {filterMode === "quote" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
            Search quotes, sources or reflections
          </div>
          <div style={{ position: "relative" }}>
            <input
              value={searchQuote}
              onChange={e => setSearchQuote(e.target.value)}
              placeholder="Type a keyword to search..."
              style={{ ...inputStyle, paddingLeft: 36 }}
            />
            <span style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", fontSize: 15, pointerEvents: "none" }}>🔍</span>
            {searchQuote && (
              <button onClick={() => setSearchQuote("")} style={{
                position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                background: "none", border: "none", color: "rgba(255,255,255,0.4)",
                cursor: "pointer", fontSize: 16
              }}>×</button>
            )}
          </div>
        </div>
      )}

      {/* Results header */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)"
      }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          {filtered.length} {filtered.length === 1 ? "entry" : "entries"} found
        </div>
        {filterMode === "date" && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
        {filterMode === "quote" && searchQuote && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            Results for "{searchQuote}"
          </div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>
          {filterMode === "quote" ? `No quotes matching "${searchQuote}"` : "No entries for this date."}
        </div>
      )}

      {/* Entry cards */}
      {filtered.map(entry => (
        <div key={entry.id} style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 14, padding: 18, marginBottom: 12,
          borderLeft: `3px solid ${cat.color}`
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{formatDate(entry.date)}</div>
            <DeleteButton onConfirm={() => onDelete(entry.id)} />
          </div>

          {/* Quote — displayed prominently */}
          {entry.fields.quote && (
            <div style={{
              fontSize: 15, color: "#fffffe", lineHeight: 1.7, fontStyle: "italic",
              borderLeft: `3px solid ${cat.color}`, paddingLeft: 14, marginBottom: 12
            }}>
              "{entry.fields.quote}"
            </div>
          )}

          {/* Source + Reflection as smaller badges */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {entry.fields.source && (
              <div>
                <span style={{ fontSize: 10, color: cat.color, textTransform: "uppercase", letterSpacing: "0.08em", marginRight: 8 }}>📖 Source</span>
                <span style={{ fontSize: 13, color: "rgba(255,255,255,0.65)" }}>{entry.fields.source}</span>
              </div>
            )}
            {entry.fields.reflection && (
              <div>
                <div style={{ fontSize: 10, color: cat.color, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>🪞 Reflection</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", lineHeight: 1.6 }}>{entry.fields.reflection}</div>
              </div>
            )}
          </div>

          {/* Keyword highlight hint when searching */}
          {filterMode === "quote" && searchQuote && (
            <div style={{ marginTop: 8, fontSize: 11, color: cat.color, opacity: 0.6, fontStyle: "italic" }}>
              Matched in: {[
                entry.fields.quote?.toLowerCase().includes(searchQuote.toLowerCase()) ? "Quote" : null,
                entry.fields.source?.toLowerCase().includes(searchQuote.toLowerCase()) ? "Source" : null,
                entry.fields.reflection?.toLowerCase().includes(searchQuote.toLowerCase()) ? "Reflection" : null,
              ].filter(Boolean).join(", ")}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Movies/Shows History View ─────────────────────────────────────────────────
function ShowsHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTitle, setSelectedTitle] = useState("");

  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const availableTitles = [...new Set(entries.map(e => e.fields.title).filter(Boolean))].sort();
  const firstDate = availableDates[0] || "";
  const firstTitle = availableTitles[0] || "";

  const filtered = filterMode === "date"
    ? entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate))
    : entries.filter(e => e.fields.title === (selectedTitle || firstTitle));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start logging what you watch! 🎬
      </div>
    );
  }

  return (
    <div>
      {/* Filter toggle */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["title", "🎬 By Title"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {/* Date dropdown */}
      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a date</div>
          <select value={selectedDate || firstDate} onChange={e => setSelectedDate(e.target.value)} style={selectStyle}>
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Title dropdown */}
      {filterMode === "title" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>Select a title</div>
          <select value={selectedTitle || firstTitle} onChange={e => setSelectedTitle(e.target.value)} style={selectStyle}>
            {availableTitles.map(t => (
              <option key={t} value={t}>🎬 {t}</option>
            ))}
          </select>
        </div>
      )}

      {/* Results header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>{filtered.length} {filtered.length === 1 ? "entry" : "entries"} found</div>
        {filterMode === "date" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
        {filterMode === "title" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>🎬 {selectedTitle || firstTitle}</div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>No entries for this selection.</div>
      )}

      {filtered.map(entry => (
        <div key={entry.id} style={{
          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
          borderRadius: 12, padding: 16, marginBottom: 10,
          borderLeft: `3px solid ${cat.color}`
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 8 }}>{formatDate(entry.date)}</div>
            <DeleteButton onConfirm={() => onDelete(entry.id)} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 8 }}>
            {filterMode !== "title" && entry.fields.title && (
              <div>
                <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>🎞️ Title</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.85)", marginTop: 2, fontWeight: 600 }}>{entry.fields.title}</div>
              </div>
            )}
            {entry.fields.screentime && (
              <div>
                <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>⏱️ Screen Time</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2 }}>{entry.fields.screentime} mins</div>
              </div>
            )}
            {entry.fields.rating && (
              <div>
                <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>⭐ Rating</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2 }}>{"⭐".repeat(Math.min(parseInt(entry.fields.rating), 5))}</div>
              </div>
            )}
            {entry.fields.thoughts && (
              <div style={{ gridColumn: "1 / -1" }}>
                <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>💭 Thoughts</div>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", marginTop: 2, lineHeight: 1.6 }}>{entry.fields.thoughts}</div>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Standard History View (date-only, for Inspiration, Shows, Skills etc.) ────
function StandardHistoryView({ entries, cat, onDelete }) {
  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  const [selectedDate, setSelectedDate] = useState(availableDates[0] || "");

  const firstDate = availableDates[0] || "";
  const filtered = entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start logging! 📝
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
          Select a date
        </div>
        <select
          value={selectedDate || firstDate}
          onChange={e => setSelectedDate(e.target.value)}
          style={selectStyle}
        >
          {availableDates.map(d => (
            <option key={d} value={d}>
              {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          {filtered.length} {filtered.length === 1 ? "entry" : "entries"}
        </div>
        <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
          {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </div>
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>
          No entries for this date.
        </div>
      )}

      {filtered.map(entry => {
        const isSkills = cat.id === "skills";
        const durationStr = isSkills && (entry.fields.skillDays || entry.fields.skillHours || entry.fields.skillMins)
          ? [
              entry.fields.skillDays ? `${entry.fields.skillDays}d` : null,
              entry.fields.skillHours ? `${entry.fields.skillHours}h` : null,
              entry.fields.skillMins ? `${entry.fields.skillMins}m` : null,
            ].filter(Boolean).join(" ")
          : null;
        const visibleFields = isSkills
          ? cat.fields.filter(f => !["skillDays","skillHours","skillMins"].includes(f.id))
          : cat.fields;
        return (
          <div key={entry.id} style={{
            background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
            borderRadius: 12, padding: 16, marginBottom: 10,
            borderLeft: `3px solid ${cat.color}`
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginBottom: 8 }}>{formatDate(entry.date)}</div>
              <DeleteButton onConfirm={() => onDelete(entry.id)} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 8 }}>
              {isSkills && durationStr && (
                <div>
                  <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>⏱️ Time Spent</div>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2, fontWeight: 600 }}>{durationStr}</div>
                </div>
              )}
              {visibleFields.map(f => entry.fields[f.id] ? (
                <div key={f.id}>
                  <div style={{ fontSize: 10, color: cat.color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                    {FIELD_ICONS[f.id] || "·"} {f.label}
                  </div>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", marginTop: 2, wordBreak: "break-word", lineHeight: 1.5 }}>
                    {entry.fields[f.id]}
                  </div>
                </div>
              ) : null)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Games History View with Date / Game filter ────────────────────────────────
function GamesHistoryView({ entries, cat, onDelete }) {
  const [filterMode, setFilterMode] = useState("date"); // "date" | "game"
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedGame, setSelectedGame] = useState("");

  // Unique dates that have entries
  const availableDates = [...new Set(entries.map(e => e.date.split("T")[0]))].sort().reverse();
  // Unique game types logged
  const availableGames = [...new Set(entries.map(e => e.fields.gameType).filter(Boolean))];

  // Set smart defaults when entries change
  const firstDate = availableDates[0] || "";
  const firstGame = availableGames[0] || "";

  const filtered = filterMode === "date"
    ? entries.filter(e => e.date.split("T")[0] === (selectedDate || firstDate))
    : entries.filter(e => e.fields.gameType === (selectedGame || firstGame));

  if (entries.length === 0) {
    return (
      <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "40px 0", fontSize: 14 }}>
        No entries yet. Start logging! 📝
      </div>
    );
  }

  return (
    <div>
      {/* Filter mode toggle */}
      <div style={{ display: "flex", gap: 4, marginBottom: 16, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
        {[["date", "📅 By Date"], ["game", "🎮 By Game"]].map(([mode, label]) => (
          <button key={mode} onClick={() => setFilterMode(mode)} style={{
            flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
            background: filterMode === mode ? cat.color : "transparent",
            color: filterMode === mode ? "#0f0e17" : "rgba(255,255,255,0.5)",
            fontWeight: filterMode === mode ? 700 : 400, transition: "all 0.15s"
          }}>{label}</button>
        ))}
      </div>

      {/* Date dropdown */}
      {filterMode === "date" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
            Select a date
          </div>
          <select
            value={selectedDate || firstDate}
            onChange={e => setSelectedDate(e.target.value)}
            style={selectStyle}
          >
            {availableDates.map(d => (
              <option key={d} value={d}>
                {new Date(d + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Game type picker */}
      {filterMode === "game" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
            Select a game
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {availableGames.map(g => {
              const active = (selectedGame || firstGame) === g;
              const icons = { Wordle: "🔤", Sudoku: "🔢", Domino: "🁣" };
              return (
                <button key={g} onClick={() => setSelectedGame(g)} style={{
                  padding: "8px 18px", borderRadius: 20, border: "1px solid",
                  borderColor: active ? cat.color : "rgba(255,255,255,0.1)",
                  background: active ? cat.color + "33" : "rgba(255,255,255,0.03)",
                  color: active ? cat.color : "rgba(255,255,255,0.45)",
                  cursor: "pointer", fontSize: 13, fontWeight: active ? 700 : 400,
                  transition: "all 0.15s"
                }}>
                  {icons[g] || "🎮"} {g}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Results header */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        marginBottom: 12, padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.06)"
      }}>
        <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          {filtered.length} {filtered.length === 1 ? "entry" : "entries"} found
        </div>
        {filterMode === "date" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {new Date((selectedDate || firstDate) + "T12:00:00").toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </div>
        )}
        {filterMode === "game" && filtered.length > 0 && (
          <div style={{ fontSize: 12, color: cat.color, fontWeight: 600 }}>
            {selectedGame || firstGame} history
          </div>
        )}
      </div>

      {filtered.length === 0 && (
        <div style={{ textAlign: "center", color: "rgba(255,255,255,0.3)", padding: "30px 0", fontSize: 13 }}>
          No entries for this selection.
        </div>
      )}

      {filtered.map(entry => (
        <EntryCard key={entry.id} entry={entry} cat={cat} onDelete={onDelete} hideGameType={filterMode === "game"} />
      ))}
    </div>
  );
}

// ── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [entries, setEntries] = useState({}); // { catId: [entry, ...] }
  const [activeTab, setActiveTab] = useState("dashboard");
  const [activeCat, setActiveCat] = useState(null);
  const [view, setView] = useState("log"); // log | history | stats
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState(null);
  const importRef = useRef(null);

  function showToast(msg, type = "success") {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  }

  function handleExport() {
    exportData({ categories, entries });
    showToast("✅ Journal exported successfully!");
  }

  function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    importData(file,
      (parsed) => {
        setCategories(parsed.categories);
        setEntries(parsed.entries);
        showToast("✅ Journal imported successfully!");
      },
      (err) => showToast("❌ " + err, "error")
    );
    e.target.value = "";
  }

  useEffect(() => {
    loadData().then(d => {
      if (d) {
        if (d.categories) {
          // Merge stored categories with DEFAULT_CATEGORIES to ensure
          // custom markers and fields are always up to date
          const merged = d.categories.map(stored => {
            const def = DEFAULT_CATEGORIES.find(c => c.id === stored.id);
            return def ? { ...stored, custom: def.custom, fields: def.fields.length ? def.fields : stored.fields } : stored;
          });
          // Add any new default categories not yet in stored data
          DEFAULT_CATEGORIES.forEach(def => {
            if (!merged.find(c => c.id === def.id)) merged.push(def);
          });
          setCategories(merged);
        }
        if (d.entries) setEntries(d.entries);
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (loaded) saveData({ categories, entries });
  }, [categories, entries, loaded]);

  const currentCat = categories.find(c => c.id === activeCat);
  const currentEntries = activeCat ? (entries[activeCat] || []) : [];

  function openCategory(catId) {
    setActiveCat(catId);
    setActiveTab("category");
    setView("log");
    setForm({});
    setSaved(false);
  }

  const [entryDate, setEntryDate] = useState(getToday());
  const [entryTime, setEntryTime] = useState(() => new Date().toTimeString().slice(0,5));

  function submitEntry() {
    if (!currentCat) return;
    setSaving(true);
    const isoDate = new Date(`${entryDate}T${entryTime}`).toISOString();
    const entry = { id: Date.now(), date: isoDate, fields: { ...form } };
    const updated = {
      ...entries,
      [activeCat]: [entry, ...(entries[activeCat] || [])].sort((a, b) => new Date(b.date) - new Date(a.date))
    };
    setEntries(updated);
    setForm({});
    setEntryDate(getToday());
    setEntryTime(new Date().toTimeString().slice(0,5));
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function deleteEntry(catId, entryId) {
    setEntries(prev => ({ ...prev, [catId]: (prev[catId] || []).filter(e => e.id !== entryId) }));
  }



  // Streak calculation
  function getStreak(catId) {
    const catEntries = entries[catId] || [];
    if (!catEntries.length) return 0;
    const days = [...new Set(catEntries.map(e => e.date.split("T")[0]))].sort().reverse();
    let streak = 0, cur = new Date();
    for (const day of days) {
      const d = new Date(day);
      const diff = Math.round((cur - d) / 86400000);
      if (diff <= 1) { streak++; cur = d; } else break;
    }
    return streak;
  }

  function getTodayCount(catId) {
    return (entries[catId] || []).filter(e => e.date.split("T")[0] === getToday()).length;
  }

  function totalEntries(catId) {
    return (entries[catId] || []).length;
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{
      minHeight: "100vh", background: "#0f0e17",
      fontFamily: "'Georgia', 'Times New Roman', serif",
      color: "#fffffe",
    }}>
      {/* Background texture */}
      <div style={{
        position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none",
        backgroundImage: `radial-gradient(ellipse at 20% 10%, rgba(244,162,97,0.06) 0%, transparent 60%),
          radial-gradient(ellipse at 80% 80%, rgba(99,102,241,0.06) 0%, transparent 60%)`,
      }} />

      {/* Toast notification */}
      {toast && (
        <div style={{
          position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)",
          zIndex: 999, background: toast.type === "error" ? "#450a0a" : "#052e16",
          border: `1px solid ${toast.type === "error" ? "#f87171" : "#4ade80"}`,
          borderRadius: 12, padding: "12px 24px", fontSize: 14, fontWeight: 600,
          color: toast.type === "error" ? "#f87171" : "#4ade80",
          boxShadow: "0 8px 32px rgba(0,0,0,0.5)", whiteSpace: "nowrap",
          animation: "fadeInUp 0.2s ease"
        }}>{toast.msg}</div>
      )}

      {/* Header */}
      <header style={{
        position: "sticky", top: 0, zIndex: 50,
        background: "rgba(15,14,23,0.92)", backdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(255,255,255,0.07)",
        padding: "14px 24px", display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 26 }}>📓</span>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: "0.02em", color: "#f4a261" }}>
              Bullet Journal
            </div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              {new Date().toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <NavBtn active={activeTab === "dashboard"} onClick={() => setActiveTab("dashboard")}>Dashboard</NavBtn>
          <div style={{ width: 1, height: 20, background: "rgba(255,255,255,0.12)", margin: "0 2px" }} />
          <button onClick={handleExport} title="Export journal data" style={{
            background: "rgba(244,162,97,0.12)", border: "1px solid rgba(244,162,97,0.3)",
            borderRadius: 8, color: "#f4a261", cursor: "pointer",
            padding: "7px 12px", fontSize: 13, fontWeight: 600, transition: "all 0.15s"
          }}>📤 Export</button>
          <button onClick={() => importRef.current?.click()} title="Import journal data" style={{
            background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 8, color: "rgba(255,255,255,0.6)", cursor: "pointer",
            padding: "7px 12px", fontSize: 13, fontWeight: 600, transition: "all 0.15s"
          }}>📥 Import</button>
          <input ref={importRef} type="file" accept=".json" onChange={handleImportFile}
            style={{ display: "none" }} />
        </div>
      </header>

      <div style={{ position: "relative", zIndex: 1, maxWidth: 780, margin: "0 auto", padding: "24px 16px 80px" }}>



        {/* ── Dashboard ── */}
        {activeTab === "dashboard" && (
          <div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 20 }}>
              Your Journal Collections
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 14 }}>
              {categories.map(cat => {
                const streak = getStreak(cat.id);
                const todayCount = getTodayCount(cat.id);
                const total = totalEntries(cat.id);
                return (
                  <button key={cat.id} onClick={() => openCategory(cat.id)} style={{
                    background: "rgba(255,255,255,0.03)", border: `1px solid rgba(255,255,255,0.08)`,
                    borderRadius: 16, padding: "20px", textAlign: "left", cursor: "pointer",
                    transition: "all 0.2s", color: "#fffffe",
                    position: "relative", overflow: "hidden",
                  }}
                    onMouseEnter={e => { e.currentTarget.style.background = "rgba(255,255,255,0.07)"; e.currentTarget.style.borderColor = cat.color + "55"; }}
                    onMouseLeave={e => { e.currentTarget.style.background = "rgba(255,255,255,0.03)"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; }}
                  >
                    <div style={{
                      position: "absolute", top: 0, left: 0, right: 0, height: 3,
                      background: `linear-gradient(90deg, ${cat.color}, transparent)`, borderRadius: "16px 16px 0 0"
                    }} />
                    <div style={{ fontSize: 32, marginBottom: 10 }}>{cat.emoji}</div>
                    <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{cat.name}</div>
                    <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
                      <Pill color={cat.color} icon="🔥" label={`${streak}d streak`} />
                      <Pill color="rgba(255,255,255,0.15)" icon="📅" label={`${todayCount} today`} />
                    </div>
                    <div style={{ marginTop: 8, fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{total} total entries</div>
                  </button>
                );
              })}
            </div>

            {/* Recent across all */}
            {Object.keys(entries).length > 0 && (
              <div style={{ marginTop: 36 }}>
                <div style={{ fontSize: 13, color: "rgba(255,255,255,0.35)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 16 }}>
                  Recent Activity
                </div>
                {categories.flatMap(cat => (entries[cat.id] || []).slice(0, 2).map(e => ({ ...e, cat })))
                  .sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6).map(entry => (
                    <div key={entry.id} style={{
                      display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 0",
                      borderBottom: "1px solid rgba(255,255,255,0.05)"
                    }}>
                      <span style={{ fontSize: 20, marginTop: 2 }}>{entry.cat.emoji}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, color: entry.cat.color, fontWeight: 600, marginBottom: 2 }}>{entry.cat.name}</div>
                        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", lineHeight: 1.5 }}>
                          {Object.entries(entry.fields).slice(0, 2).map(([k, v]) => v ? `${v}` : "").filter(Boolean).join(" · ")}
                        </div>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.25)", marginTop: 3 }}>{formatDate(entry.date)}</div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* ── Category View ── */}
        {activeTab === "category" && currentCat && (
          <div>
            {/* Back + header */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
              <button onClick={() => setActiveTab("dashboard")} style={{
                background: "none", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8,
                color: "rgba(255,255,255,0.5)", cursor: "pointer", padding: "6px 12px", fontSize: 13
              }}>← Back</button>
              <span style={{ fontSize: 28 }}>{currentCat.emoji}</span>
              <div>
                <div style={{ fontSize: 20, fontWeight: 700, color: currentCat.color }}>{currentCat.name}</div>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>{currentEntries.length} entries · {getStreak(activeCat)}d streak 🔥</div>
              </div>
            </div>

            {/* Sub-tabs */}
            <div style={{ display: "flex", gap: 4, marginBottom: 24, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 4 }}>
              {["log", "history", "stats"].map(v => (
                <button key={v} onClick={() => setView(v)} style={{
                  flex: 1, padding: "8px 0", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13,
                  background: view === v ? currentCat.color : "transparent",
                  color: view === v ? "#0f0e17" : "rgba(255,255,255,0.5)",
                  fontWeight: view === v ? 700 : 400, transition: "all 0.15s",
                  textTransform: "capitalize"
                }}>{v === "log" ? "📝 Log" : v === "history" ? "📋 History" : "📊 Stats"}</button>
              ))}
            </div>

            {/* LOG */}
            {view === "log" && (
              <div style={{
                background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 16, padding: 24
              }}>
                {/* Date/time picker */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 12, color: currentCat.color, marginBottom: 8, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    🗓️ Entry Date &amp; Time
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <input
                      type="date"
                      value={entryDate}
                      max={getToday()}
                      onChange={e => setEntryDate(e.target.value)}
                      style={{ ...inputStyle, colorScheme: "dark" }}
                    />
                    <input
                      type="time"
                      value={entryTime}
                      onChange={e => setEntryTime(e.target.value)}
                      style={{ ...inputStyle, colorScheme: "dark" }}
                    />
                  </div>
                  {entryDate !== getToday() ? (
                    <div style={{
                      marginTop: 8, padding: "6px 12px", borderRadius: 8,
                      background: `${currentCat.color}22`, border: `1px solid ${currentCat.color}44`,
                      fontSize: 12, color: currentCat.color
                    }}>
                      📅 Backdating to {new Date(`${entryDate}T${entryTime}`).toLocaleDateString("en-SG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                    </div>
                  ) : (
                    <div style={{ marginTop: 6, fontSize: 11, color: "rgba(255,255,255,0.25)" }}>
                      Logging for today · change the date above to backfill a past entry
                    </div>
                  )}
                </div>

                <div style={{ height: 1, background: "rgba(255,255,255,0.07)", marginBottom: 20 }} />

                {currentCat.custom === "weight" ? (
                  <WeightLogForm form={form} setForm={setForm} color={currentCat.color} />
                ) : currentCat.custom === "hilo" ? (
                  <HiLoLogForm form={form} setForm={setForm} color={currentCat.color} />
                ) : currentCat.custom === "skills" ? (
                  <SkillsLogForm form={form} setForm={setForm} color={currentCat.color} />
                ) : currentCat.custom === "misc" ? (
                  <MiscLogForm form={form} setForm={setForm} color={currentCat.color} />
                ) : currentCat.custom === "exercise" ? (
                  <ExerciseLogForm form={form} setForm={setForm} color={currentCat.color} />
                ) : currentCat.custom === "games" ? (
                  <GamesLogForm form={form} setForm={setForm} color={currentCat.color} />
                ) : (
                  currentCat.fields.map(field => (
                    <div key={field.id} style={{ marginBottom: 16 }}>
                      <label style={{ display: "block", fontSize: 12, color: currentCat.color, marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                        {FIELD_ICONS[field.id] || "·"} {field.label}
                      </label>
                      {field.type === "textarea" ? (
                        <textarea
                          value={form[field.id] || ""}
                          onChange={e => setForm(p => ({ ...p, [field.id]: e.target.value }))}
                          placeholder={field.placeholder}
                          rows={3}
                          style={{ ...inputStyle, resize: "vertical", lineHeight: 1.6 }}
                        />
                      ) : (
                        <input
                          type={field.type}
                          value={form[field.id] || ""}
                          onChange={e => setForm(p => ({ ...p, [field.id]: e.target.value }))}
                          placeholder={field.placeholder}
                          style={inputStyle}
                        />
                      )}
                    </div>
                  ))
                )}
                {(() => {
                  const isWordleSuccessWithoutMoves =
                    currentCat.custom === "games" &&
                    form.gameType === "Wordle" &&
                    form.status === "Success" &&
                    !form.moves;
                  return (
                    <div>
                      <button onClick={submitEntry} disabled={isWordleSuccessWithoutMoves} style={{
                        ...btnStyle(currentCat.color, "#0f0e17"),
                        width: "100%", marginTop: 8, fontSize: 15, padding: "12px",
                        opacity: isWordleSuccessWithoutMoves ? 0.35 : saving ? 0.6 : 1,
                        cursor: isWordleSuccessWithoutMoves ? "not-allowed" : "pointer"
                      }}>
                        {saved ? "✓ Saved!" : saving ? "Saving..." : entryDate !== getToday() ? "💾 Save Past Entry" : "Save Entry"}
                      </button>
                      {isWordleSuccessWithoutMoves && (
                        <div style={{ textAlign: "center", marginTop: 8, fontSize: 12, color: "#f87171" }}>
                          Please select the number of attempts to save
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* HISTORY */}
            {view === "history" && (
              currentCat.custom === "weight" ? (
                <WeightHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "hilo" ? (
                <HiLoHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "skills" ? (
                <SkillsHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "misc" ? (
                <MiscHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "exercise" ? (
                <ExerciseHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "games" ? (
                <GamesHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "shows" ? (
                <ShowsHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : currentCat.custom === "inspiration" ? (
                <InspirationHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              ) : (
                <StandardHistoryView
                  entries={currentEntries}
                  cat={currentCat}
                  onDelete={(id) => deleteEntry(activeCat, id)}
                />
              )
            )}

            {/* STATS */}
            {view === "stats" && (
              currentCat.custom === "weight"
                ? <WeightStatsView entries={currentEntries} color={currentCat.color} />
                : currentCat.custom === "hilo"
                ? <HiLoStatsView entries={currentEntries} color={currentCat.color} />
                : currentCat.custom === "skills"
                ? <SkillsStatsView entries={currentEntries} color={currentCat.color} />
                : currentCat.custom === "misc"
                ? <MiscStatsView entries={currentEntries} color={currentCat.color} />
                : currentCat.custom === "exercise"
                ? <ExerciseStatsView entries={currentEntries} color={currentCat.color} />
                : currentCat.custom === "games"
                ? <GamesStatsView entries={currentEntries} color={currentCat.color} />
                : <div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
                      {[
                        { label: "Total Entries", value: currentEntries.length, icon: "📋" },
                        { label: "Day Streak", value: getStreak(activeCat) + " 🔥", icon: "🔥" },
                        { label: "This Month", value: currentEntries.filter(e => e.date.startsWith(new Date().toISOString().slice(0, 7))).length, icon: "📅" },
                      ].map(s => (
                        <div key={s.label} style={{
                          background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
                          borderRadius: 12, padding: 16, textAlign: "center"
                        }}>
                          <div style={{ fontSize: 28, marginBottom: 6 }}>{s.icon}</div>
                          <div style={{ fontSize: 22, fontWeight: 700, color: currentCat.color }}>{s.value}</div>
                          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginTop: 4 }}>{s.label}</div>
                        </div>
                      ))}
                    </div>
                    {currentCat.fields.filter(f => f.type === "number").map(f => (
                      <div key={f.id} style={{
                        background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)",
                        borderRadius: 12, padding: 16, marginBottom: 12
                      }}>
                        <div style={{ fontSize: 13, color: currentCat.color, marginBottom: 10, fontWeight: 600 }}>
                          {FIELD_ICONS[f.id] || "·"} {f.label} — last 14 entries
                        </div>
                        <Sparkline entries={currentEntries} fieldId={f.id} color={currentCat.color} />
                      </div>
                    ))}
                  </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Small helpers ─────────────────────────────────────────────────────────────
function NavBtn({ children, active, onClick }) {
  return (
    <button onClick={onClick} style={{
      background: active ? "#f4a261" : "rgba(255,255,255,0.06)",
      border: "none", borderRadius: 8, color: active ? "#0f0e17" : "rgba(255,255,255,0.6)",
      cursor: "pointer", padding: "7px 14px", fontSize: 13, fontWeight: active ? 700 : 400,
      transition: "all 0.15s"
    }}>{children}</button>
  );
}

function Pill({ color, icon, label }) {
  return (
    <span style={{
      background: `${color}22`, border: `1px solid ${color}44`,
      borderRadius: 20, padding: "2px 8px", fontSize: 11, color,
      display: "inline-flex", alignItems: "center", gap: 4
    }}>{icon} {label}</span>
  );
}

function GameBadge({ label, value, color }) {
  return (
    <div style={{
      background: `${color}15`, border: `1px solid ${color}33`,
      borderRadius: 8, padding: "6px 10px", minWidth: 80
    }}>
      <div style={{ fontSize: 10, color, opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 13, color: "#fffffe", fontWeight: 600 }}>{value}</div>
    </div>
  );
}

function btnStyle(bg, color) {
  return {
    background: bg, color, border: "none", borderRadius: 10,
    padding: "10px 20px", cursor: "pointer", fontSize: 14, fontWeight: 700,
    transition: "opacity 0.15s"
  };
}

const inputStyle = {
  width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: 8, color: "#fffffe", padding: "10px 12px", fontSize: 14,
  outline: "none", boxSizing: "border-box", fontFamily: "inherit",
};
