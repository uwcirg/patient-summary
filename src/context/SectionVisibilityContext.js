import { createContext } from "react";

// Which sections the user has hidden with the section list. Without a provider nothing
// is hidden, and the section list has no checkboxes (`canHide` is false).
export const SectionVisibilityContext = createContext({
  canHide: false,
  hiddenSections: [],
  isHidden: () => false,
  toggleSection: () => {},
  showSection: () => {},
  showAll: () => {},
});
