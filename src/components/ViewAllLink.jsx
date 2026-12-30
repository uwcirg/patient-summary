import * as React from "react";
import Link from "@mui/material/Link";
import { ViewAllContext } from "@/context/ViewAllContext";

// "View all" inside an opened row of a compact list, e.g. "5 older — shown in View all".
// Plain text outside a card. For records left out of the list itself, the card has its own
// link at the bottom (see `summaryHasMore` in the section config).
export default function ViewAllLink() {
  const openAll = React.useContext(ViewAllContext);
  if (!openAll) return "View all";
  return (
    <Link
      component="button"
      type="button"
      underline={"none"}
      variant="inherit"
      onClick={openAll}
      sx={{ verticalAlign: "baseline" }}
    >
      View all
    </Link>
  );
}
