import React, { useContext } from "react";
import PropTypes from "prop-types";
import { SectionVisibilityContext } from "@/context/SectionVisibilityContext";

// Hides its content when the user hid the section. The content stays in the page, so
// what was opened or sorted in it is kept, and it isn't rendered again.
export default function HideableSection({ id, children }) {
  const { isHidden } = useContext(SectionVisibilityContext);
  return <div className={isHidden(id) ? "section-hidden" : undefined}>{children}</div>;
}

HideableSection.propTypes = {
  id: PropTypes.string.isRequired,
  children: PropTypes.node,
};
