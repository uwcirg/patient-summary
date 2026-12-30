import React, { useCallback, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { getListedSections } from "@util";
import { SectionVisibilityContext } from "./SectionVisibilityContext";

const toKey = (id) => String(id).toLowerCase();

export default function SectionVisibilityProvider({ sections, children }) {
  const [hiddenIds, setHiddenIds] = useState(() => new Set());

  const toggleSection = useCallback((id) => {
    setHiddenIds((current) => {
      const next = new Set(current);
      if (!next.delete(toKey(id))) next.add(toKey(id));
      return next;
    });
  }, []);
  const showSection = useCallback((id) => {
    setHiddenIds((current) => {
      if (!current.has(toKey(id))) return current;
      const next = new Set(current);
      next.delete(toKey(id));
      return next;
    });
  }, []);
  const showAll = useCallback(() => setHiddenIds(new Set()), []);

  const value = useMemo(() => {
    // By id: a section can be listed on its own and as a card of the Summary.
    const byId = new Map(getListedSections(sections).map((s) => [toKey(s.id), s]));
    return {
      canHide: byId.size > 1,
      hiddenSections: [...byId].filter(([id]) => hiddenIds.has(id)).map(([, section]) => section),
      isHidden: (id) => hiddenIds.has(toKey(id)),
      toggleSection,
      showSection,
      showAll,
    };
  }, [sections, hiddenIds, toggleSection, showSection, showAll]);

  return <SectionVisibilityContext.Provider value={value}>{children}</SectionVisibilityContext.Provider>;
}

SectionVisibilityProvider.propTypes = {
  sections: PropTypes.array,
  children: PropTypes.node,
};
