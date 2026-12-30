import React, { useCallback, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { SectionOrderContext } from "./SectionOrderContext";

// Kept in sessionStorage: survives a reload, and is gone when the tab is closed.
export const SECTION_ORDER_KEY = "patient-summary-section-order";

const toKey = (id) => String(id).toLowerCase();

const readOrders = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SECTION_ORDER_KEY));
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([, ids]) => Array.isArray(ids)));
  } catch (e) {
    console.warn("Unable to read the saved section order", e);
    return {};
  }
};

// Storage can be blocked, e.g. in an EHR's frame. The order then lasts until a reload.
const saveOrders = (orders) => {
  try {
    if (Object.keys(orders).length) sessionStorage.setItem(SECTION_ORDER_KEY, JSON.stringify(orders));
    else sessionStorage.removeItem(SECTION_ORDER_KEY);
  } catch (e) {
    console.warn("Unable to save the section order", e);
  }
};

// Sections that aren't in `ids` (e.g. the Summary itself) keep their place in the list;
// the others fill the remaining places in the order of `ids`.
export const applyOrder = (list, ids) => {
  if (!ids?.length) return list;
  const rank = new Map(ids.map((id, index) => [toKey(id), index]));
  const known = list.filter((s) => rank.has(toKey(s.id))).sort((a, b) => rank.get(toKey(a.id)) - rank.get(toKey(b.id)));
  let next = 0;
  return list.map((s) => (rank.has(toKey(s.id)) ? known[next++] : s));
};

export default function SectionOrderProvider({ children }) {
  const [orders, setOrders] = useState(readOrders);

  const setOrder = useCallback(
    (group, ids) => {
      const next = { ...orders, [group]: ids.map(toKey) };
      saveOrders(next);
      setOrders(next);
    },
    [orders],
  );
  const resetOrder = useCallback(() => {
    saveOrders({});
    setOrders({});
  }, []);
  const orderSections = useCallback((group, list) => applyOrder(list, orders[group]), [orders]);

  const value = useMemo(
    () => ({ canReorder: true, orderSections, setOrder, resetOrder }),
    [orderSections, setOrder, resetOrder],
  );
  return <SectionOrderContext.Provider value={value}>{children}</SectionOrderContext.Provider>;
}

SectionOrderProvider.propTypes = {
  children: PropTypes.node,
};
