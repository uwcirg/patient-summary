import React, { useMemo, useState } from "react";
import PropTypes from "prop-types";
import { SectionCountsContext } from "./SectionCountsContext";

export default function SectionCountsProvider({ children }) {
  const [counts, setCounts] = useState({});
  const value = useMemo(() => ({ counts, setCounts }), [counts]);
  return <SectionCountsContext.Provider value={value}>{children}</SectionCountsContext.Provider>;
}

SectionCountsProvider.propTypes = {
  children: PropTypes.node,
};
