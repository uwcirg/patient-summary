import React, { useContext, useId } from "react";
import { flushSync } from "react-dom";
import PropTypes from "prop-types";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTheme } from "@mui/material/styles";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import { isEmptyArray, scrollToElement } from "@util";
import { SectionCountsContext } from "@/context/SectionCountsContext";
import { CARDS_GROUP, SectionOrderContext, SECTIONS_GROUP } from "@/context/SectionOrderContext";
import { SectionVisibilityContext } from "@/context/SectionVisibilityContext";

// A section can be listed on its own and as a card, so its id alone isn't unique.
const toDragId = (group, id) => `${group}:${String(id).toLowerCase()}`;

// Sections can only be dropped within their own group.
const closestInGroup = (args) => {
  const group = args.active.data.current?.group;
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => c.data.current?.group === group),
  });
};
const verticalOnly = ({ transform }) => ({ ...transform, x: 0 });

// What a screen reader says while a section is dragged.
const titleOf = (item) => item?.data.current?.title ?? "Section";
const positionOf = (item) => {
  const { index, items } = item.data.current.sortable;
  return `position ${index + 1} of ${items.length}`;
};
const announcements = {
  onDragStart: ({ active }) => `Picked up ${titleOf(active)}.`,
  onDragOver: ({ active, over }) => (over ? `${titleOf(active)} is at ${positionOf(over)}.` : undefined),
  onDragEnd: ({ active, over }) =>
    over ? `${titleOf(active)} was dropped at ${positionOf(over)}.` : `${titleOf(active)} was dropped.`,
  onDragCancel: ({ active }) => `Move cancelled. ${titleOf(active)} is back in its place.`,
};

function SectionRow({ section, group, expanded, showHandle, onClickEvent }) {
  const theme = useTheme();
  const { canHide, isHidden, toggleSection, showSection } = useContext(SectionVisibilityContext);
  const { counts } = useContext(SectionCountsContext);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: toDragId(group, section.id),
    data: { group, title: section.title },
    disabled: !showHandle,
  });
  const hidden = isHidden(section.id);
  const count = counts[String(section.id).toLowerCase()];
  const hasCount = count != null;
  const iconTitle = hasCount ? `${section.title} (${count})` : section.title;

  const renderToggle = () => (
    <Checkbox
      size="small"
      edge="end"
      checked={!hidden}
      onChange={() => toggleSection(section.id)}
      // not a click on the row: don't scroll, or close the mobile menu
      onClick={(e) => e.stopPropagation()}
      title={hidden ? "Show this section" : "Hide this section"}
      slotProps={{ input: { "aria-label": `Show ${section.title}` } }}
    />
  );

  return (
    <ListItem
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      disablePadding
      sx={{
        minHeight: "50px",
        ...(isDragging && { zIndex: 1, bgcolor: "background.paper", boxShadow: 3 }),
      }}
      secondaryAction={canHide && expanded ? renderToggle() : undefined}
      onClick={(e) => {
        e.stopPropagation();
        // Now, not on the next render: a hidden section can't be scrolled to.
        if (hidden) flushSync(() => showSection(section.id));
        scrollToElement(`anchor_${String(section.id).toLowerCase()}`);
        if (onClickEvent) onClickEvent();
      }}
    >
      {showHandle && (
        <IconButton
          size="small"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Move ${section.title}`}
          title="Drag to change the order"
          // not a click on the row
          onClick={(e) => e.stopPropagation()}
          // touchAction: dragging the handle by touch must not scroll the list
          sx={{
            p: 0.25,
            pl: 1,
            color: "text.disabled",
            cursor: isDragging ? "grabbing" : "grab",
            touchAction: "none",
          }}
        >
          <DragIndicatorIcon fontSize="small" />
        </IconButton>
      )}
      <ListItemButton sx={{ opacity: hidden ? 0.5 : 1, ...(showHandle && { pl: 0.5 }) }}>
        {section.icon && (
          <ListItemIcon
            title={hidden ? `${iconTitle} (hidden)` : iconTitle}
            sx={{
              minWidth: theme.spacing(4),
            }}
          >
            {section.icon()}
          </ListItemIcon>
        )}

        {expanded && (
          <ListItemText
            primary={section.title}
            slotProps={{
              primary: {
                variant: "subtitle2",
                component: "h3",
                sx: {
                  fontWeight: 500,
                  whiteSpace: "normal",
                  textWrap: "balance",
                },
              },
            }}
          />
        )}
        {expanded && hasCount && <Chip size="small" label={count} sx={{ ml: 1, flexShrink: 0 }} />}
      </ListItemButton>
    </ListItem>
  );
}

SectionRow.propTypes = {
  section: PropTypes.object.isRequired,
  group: PropTypes.string.isRequired,
  expanded: PropTypes.bool,
  showHandle: PropTypes.bool,
  onClickEvent: PropTypes.func,
};

// Click a section to scroll to it (a hidden one is shown again first); its checkbox
// shows or hides it, and its handle moves it. The checkboxes and handles need room, so
// the collapsed list doesn't have them.
export default function SectionList(props) {
  const { list, onClickEvent, expanded } = props;
  const { canHide, hiddenSections, showAll } = useContext(SectionVisibilityContext);
  const { canReorder, orderSections, setOrder, resetOrder } = useContext(SectionOrderContext);
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // The cards of the Summary are listed in its place.
  const toRows = (order) =>
    order(SECTIONS_GROUP, list ?? []).flatMap((section) =>
      section.subSections?.length
        ? order(CARDS_GROUP, section.subSections).map((card) => ({ group: CARDS_GROUP, section: card }))
        : { group: SECTIONS_GROUP, section },
    );
  const rows = toRows(orderSections);
  if (isEmptyArray(rows)) return false;
  const idsOf = (group) => rows.filter((row) => row.group === group).map((row) => row.section.id);
  const canMove = { [CARDS_GROUP]: idsOf(CARDS_GROUP).length > 1, [SECTIONS_GROUP]: idsOf(SECTIONS_GROUP).length > 1 };

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    const { group } = active.data.current;
    const ids = idsOf(group);
    const indexOf = (dragId) => ids.findIndex((id) => toDragId(group, id) === dragId);
    setOrder(group, arrayMove(ids, indexOf(active.id), indexOf(over.id)));
  };

  // One list for the page, though each group is sorted by itself: consecutive rows of
  // the same group share a SortableContext, which needs all ids of the group.
  const renderRow = ({ group, section }) => (
    <SectionRow
      key={toDragId(group, section.id)}
      section={section}
      group={group}
      expanded={expanded}
      showHandle={Boolean(canReorder && expanded && canMove[group])}
      onClickEvent={onClickEvent}
    />
  );
  const blocks = [];
  rows.forEach((row) => {
    const last = blocks[blocks.length - 1];
    if (last?.group === row.group) last.rows.push(row);
    else blocks.push({ group: row.group, rows: [row] });
  });

  // Not when sections were moved back to where they were.
  const defaultRows = toRows((group, sections) => sections);
  const isReordered = rows.some((row, index) => row.section.id !== defaultRows[index].section.id);
  const showReset = canReorder && expanded && isReordered;
  const showShowAll = canHide && expanded && hiddenSections.length > 0;

  return (
    <>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestInGroup}
        modifiers={[verticalOnly]}
        accessibility={{ announcements }}
        onDragEnd={handleDragEnd}
      >
        <List className="sections-list" aria-label="sections list">
          {blocks.map((block, index) => (
            <SortableContext
              key={index} // not by its first section, which changes when sections are moved
              items={idsOf(block.group).map((id) => toDragId(block.group, id))}
              strategy={verticalListSortingStrategy}
            >
              {block.rows.map(renderRow)}
            </SortableContext>
          ))}
        </List>
      </DndContext>
      {(showShowAll || showReset) && (
        <Box sx={{ ml: 1, mt: 1, mb: 1, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          {showShowAll && (
            <Button
              size="small"
              sx={{ pl: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                showAll();
              }}
            >
              Show all sections
            </Button>
          )}
          {showReset && (
            <Button
              size="small"
              sx={{ pl: 1 }}
              onClick={(e) => {
                e.stopPropagation();
                resetOrder();
              }}
            >
              Reset order
            </Button>
          )}
        </Box>
      )}
    </>
  );
}

SectionList.propTypes = {
  list: PropTypes.array,
  onClickEvent: PropTypes.func,
  expandFlag: PropTypes.bool,
  expanded: PropTypes.bool,
};
