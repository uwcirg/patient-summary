import React, { useContext } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import { SectionVisibilityContext } from "@/context/SectionVisibilityContext";

// Names the sections the user has hidden, so the page (also when printed) isn't
// mistaken for the complete record.
export default function HiddenSectionsNotice() {
  const { hiddenSections, showAll } = useContext(SectionVisibilityContext);
  if (!hiddenSections.length) return null;
  return (
    <Alert
      severity="info"
      className="hidden-sections-notice"
      sx={{ m: 1 }}
      action={
        <Button color="inherit" size="small" className="print-hidden" onClick={showAll}>
          Show all
        </Button>
      }
    >
      Hidden from view: {hiddenSections.map((section) => section.title).join(", ")}
    </Alert>
  );
}
