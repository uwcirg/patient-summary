import { createContext } from "react";

// Sections are ordered within their group: the cards of the Summary, and the sections
// shown on their own.
export const CARDS_GROUP = "cards";
export const SECTIONS_GROUP = "sections";

// The order the user gave the sections by dragging them in the section list. Without a
// provider they keep their default order and can't be dragged (`canReorder` is false).
//   orderSections(group, list) – the list in the user's order
//   setOrder(group, ids)       – ids: every section of the group, in the new order
export const SectionOrderContext = createContext({
  canReorder: false,
  orderSections: (group, list) => list,
  setOrder: () => {},
  resetOrder: () => {},
});
