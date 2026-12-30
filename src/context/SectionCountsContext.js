import { createContext } from "react";

// Number of records per section (section id, lower case => number), shown in the section
// list. The Dashboard sets them, as it has the data; the list is outside of it.
// A section without a count has none to show: still loading, failed, or not a list.
export const SectionCountsContext = createContext({ counts: {}, setCounts: () => {} });
