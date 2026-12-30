// Vitals shown in the Vitals Overview section, in display order.
//
// unit:      unit to display (UCUM code). Its label comes from UNIT_LABELS in @/consts.
// dimension: optional; "mass" or "length". Readings in other units are converted to
//            `unit` using CONVERSIONS in @/consts. Without it, values are shown as recorded.
// codes:     LOINC codes that identify the vital.
// names:     lowercase names, matched exactly when no code matches.
// parts:     optional; for vitals made of several values, such as blood pressure.
export const VITALS_CONFIG = [
  {
    id: "bloodPressure",
    label: "Blood Pressure",
    unit: "mm[Hg]",
    decimals: 0,
    codes: ["85354-9", "55284-4", "35094-2"],
    names: ["blood pressure", "blood pressure panel", "blood pressure panel with all children optional"],
    parts: [
      { key: "systolic", label: "Systolic", codes: ["8480-6"], names: ["systolic blood pressure", "systolic"] },
      { key: "diastolic", label: "Diastolic", codes: ["8462-4"], names: ["diastolic blood pressure", "diastolic"] },
    ],
  },
  {
    id: "heartRate",
    label: "Heart Rate",
    unit: "/min",
    decimals: 0,
    codes: ["8867-4"],
    names: ["heart rate", "pulse", "pulse rate"],
  },
  {
    id: "height",
    label: "Height",
    unit: "cm",
    dimension: "length",
    decimals: 1,
    codes: ["8302-2", "3137-7"],
    names: ["body height", "height", "body height measured"],
  },
  {
    id: "weight",
    label: "Weight",
    unit: "kg",
    dimension: "mass",
    decimals: 1,
    codes: ["29463-7", "3141-9"],
    names: ["body weight", "weight", "body weight measured"],
  },
];
