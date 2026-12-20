'use client';
import React from "react";
import type { PrimitiveRegistry } from "./primitives";

/** Props every SDUI leaf component receives from the engine. Platform-neutral. */
export type SduiLeafProps = {
  id?: string;
  meta?: any;
  data?: any;
  onChange?: (id: string, value: any) => void;
  onAction?: (meta: any, data?: any) => void;
  [key: string]: any;
};

/**
 * The record a TEXT row's `{key}` blanks are filled from. A SINGLE data source
 * arrives as `{ [ref_data_id]: record }`, so look inside it first.
 */
const templateRecord = (meta: any, data: any): Record<string, unknown> | null => {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const refId = meta?.refDataId || meta?.ref_data_id;
  const inner = refId ? data[refId] : undefined;
  if (inner && typeof inner === "object" && !Array.isArray(inner)) return inner;
  return data;
};

/**
 * Fills `{key}` blanks from the record, like the web TextField. Blanks with no
 * value are left as they are (same as the web), so nothing silently disappears.
 */
export const fillTextTemplate = (text: unknown, record: Record<string, unknown> | null): string => {
  const value = typeof text === "string" ? text : text == null ? "" : String(text);
  if (!record) return value;
  return value.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) => {
    const v = record[key];
    return v === undefined || v === null ? match : String(v);
  });
};

/** A platform-owned registry mapping `component_type` → leaf component. */
export type ComponentRegistry = Record<string, React.ComponentType<SduiLeafProps>>;

/**
 * Platform-neutral base leaves (GROUP/TEXT/BUTTON) built from injected primitives.
 * Web injects webPrimitives (span/button); mobile injects RN primitives (Text/Pressable).
 * Platform-specific leaves (images, maps, sliders …) are merged on top by each app.
 */
export function createBaseComponentMap(primitives: PrimitiveRegistry): ComponentRegistry {
  const { Txt, Btn } = primitives;

  const GroupComponent: React.FC<SduiLeafProps> = ({ children }) =>
    (children as React.ReactElement) ?? null;

  const TextField: React.FC<SduiLeafProps> = ({ meta, data }) => {
    const raw =
      typeof data === "string"
        ? data
        : data?.[meta?.componentId || meta?.component_id] ??
          meta?.labelText ??
          meta?.label_text ??
          "";
    const text = fillTextTemplate(raw, templateRecord(meta, data));
    return <Txt className={`text-field ${meta?.cssClass || meta?.css_class || ""}`.trim()}>{text}</Txt>;
  };

  const ButtonField: React.FC<SduiLeafProps> = ({ meta, onAction }) => {
    const label = meta?.labelText || meta?.label_text || "";
    return (
      <Btn
        className={`btn-field ${meta?.cssClass || meta?.css_class || ""}`.trim()}
        onPress={() => onAction?.(meta)}
      >
        {label}
      </Btn>
    );
  };

  return {
    GROUP: GroupComponent,
    TEXT: TextField,
    BUTTON: ButtonField,
  };
}
