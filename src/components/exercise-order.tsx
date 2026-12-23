"use client";

import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  restrictToVerticalAxis,
  restrictToParentElement,
} from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { PlanExercise } from "@/lib/training-types";
import { Icon } from "./icon";

type Props = {
  exercises: PlanExercise[];
  onChange: (next: PlanExercise[]) => void;
  onSettings: (index: number) => void;
};

export function ExerciseOrder({ exercises, onChange, onSettings }: Props) {
  const [dragged, setDragged] = useState<PlanExercise | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const keys = exercises.map((e) => e.key);
  function move(from: number, to: number) {
    if (from === to || !exercises[from] || !exercises[to]) return;
    onChange(arrayMove(exercises, from, to));
    setAnnouncement(
      `Moved ${exercises[from].name} to position ${to + 1} of ${exercises.length}.`,
    );
  }

  return (
    <div className="exercise-order">
      <p className="order-status" role="status" aria-atomic="true">
        {announcement}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        accessibility={{
          screenReaderInstructions: {
            draggable: "Use the up or down arrow key to move this exercise.",
          },
          announcements: {
            onDragStart: ({ active }) =>
              `Moving ${exercises[keys.indexOf(String(active.id))].name}.`,
            onDragOver: ({ over }) =>
              over
                ? `Position ${keys.indexOf(String(over.id)) + 1} of ${keys.length}.`
                : undefined,
            onDragEnd: () => undefined,
            onDragCancel: () => "Move cancelled.",
          },
        }}
        onDragStart={({ active }) => {
          setDragged(exercises[keys.indexOf(String(active.id))]);
        }}
        onDragCancel={() => setDragged(null)}
        onDragEnd={({ active, over }) => {
          setDragged(null);
          if (over)
            move(
              keys.indexOf(String(active.id)),
              keys.indexOf(String(over.id)),
            );
        }}
      >
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ol aria-label="Exercise order">
            {exercises.map((exercise, index) => (
              <ExerciseRow
                key={exercise.key}
                exercise={exercise}
                index={index}
                count={exercises.length}
                onMove={(to) => move(index, to)}
                onSettings={() => onSettings(index)}
                onRemove={() =>
                  onChange(
                    exercises.filter((item) => item.key !== exercise.key),
                  )
                }
              />
            ))}
          </ol>
        </SortableContext>
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className="builder-lift dragging" aria-hidden="true">
              <Icon name="grip" />
              <ExerciseLabel
                exercise={dragged}
                index={exercises.indexOf(dragged)}
              />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function ExerciseLabel({
  exercise: e,
  index,
}: {
  exercise: PlanExercise;
  index: number;
}) {
  return (
    <>
      <span className="lift-number">{index + 1}</span>
      <div className="grow min-w-0">
        <strong>{e.name}</strong>
        <p>
          {e.sets} × {e.reps} · {e.unit} · {e.step} steps
          {e.kind === "assistance" ? " · Assisted" : ""}
        </p>
      </div>
    </>
  );
}

function ExerciseRow({
  exercise,
  index,
  count,
  onMove,
  onSettings,
  onRemove,
}: {
  exercise: PlanExercise;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onSettings: () => void;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: exercise.key, disabled: count < 2 });
  const { name } = exercise;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "drop-slot" : undefined}
    >
      <div className="builder-lift">
        {count > 1 && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            className="order-grip"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${name}, position ${index + 1} of ${count}`}
            aria-keyshortcuts="ArrowUp ArrowDown"
            onKeyDown={(event) => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              const handle = event.currentTarget;
              onMove(index + (event.key === "ArrowUp" ? -1 : 1));
              requestAnimationFrame(() => {
                handle.focus({ preventScroll: true });
                handle.scrollIntoView({ block: "nearest" });
              });
            }}
          >
            <Icon name="grip" />
          </button>
        )}
        <ExerciseLabel exercise={exercise} index={index} />
        <div className="lift-actions">
          {count > 1 && (
            <>
              <button
                type="button"
                className="icon-btn"
                disabled={index === 0}
                aria-label={`Move ${name} up`}
                onClick={() => onMove(index - 1)}
              >
                <Icon name="up" />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={index === count - 1}
                aria-label={`Move ${name} down`}
                onClick={() => onMove(index + 1)}
              >
                <Icon name="down" />
              </button>
            </>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label={`Settings for ${name}`}
            onClick={onSettings}
          >
            <Icon name="settings" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
          >
            <Icon name="close" />
          </button>
        </div>
      </div>
    </li>
  );
}
