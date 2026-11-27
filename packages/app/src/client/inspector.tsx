import type { Display, ThemeSlot } from "./display.ts";
import { optionsForMode } from "./display.ts";
import { pageThemesFor, type PageThemeScheme } from "./page-theme.ts";
import {
  SCALE_PRESETS,
  WIDTH_PRESETS,
  type PresetAxis,
  type Presets,
  type ScalePreset,
  type WidthPreset,
} from "./view-presets.ts";
import { Dropdown, Group, Segmented } from "./system/controls";
import { WidthGlyph } from "./system/icons";

const WIDTH_LABELS: Record<WidthPreset, string> = {
  narrow: "Narrow",
  normal: "Normal",
  wide: "Wide",
};

const SCALE_LABELS: Record<ScalePreset, string> = {
  small: "Small",
  normal: "Normal",
  large: "Large",
};

/** Three rules of increasing length: the width preset as a picture. */
const WIDTH_GLYPHS: Record<WidthPreset, readonly [number, number, number]> = {
  narrow: [6, 8, 6],
  normal: [10, 12, 10],
  wide: [14, 16, 14],
};

const SCALE_GLYPHS: Record<ScalePreset, string> = {
  small: "A−",
  normal: "A",
  large: "A+",
};

export type InspectorPanelProps = {
  readonly mode: PageThemeScheme;
  readonly pageTheme: string;
  readonly display: Display;
  readonly presets: Presets;
  readonly onPageThemeChange: (name: string) => void;
  readonly onThemeChange: (slot: ThemeSlot, id: string) => void;
  readonly onPresetChange: (axis: PresetAxis, value: string) => void;
};

/**
 * The inspector's contents. Presentation only: values in, callbacks out.
 * Two groups today; configuration and export add their own groups here.
 */
export const InspectorPanel = ({
  mode,
  pageTheme,
  display,
  presets,
  onPageThemeChange,
  onThemeChange,
  onPresetChange,
}: InspectorPanelProps) => (
  <>
    <Group title="Appearance">
      <Dropdown
        label="Page theme"
        name="Page theme"
        value={pageTheme}
        dataAttributes={{ "data-page-theme-select": mode }}
        options={pageThemesFor(mode).map((theme) => ({ value: theme.name, label: theme.label }))}
        onChange={onPageThemeChange}
      />
      <Dropdown
        label="Code theme"
        name="Code theme"
        value={display[mode].id}
        dataAttributes={{ "data-theme-select": mode }}
        options={optionsForMode(mode).map((option) => ({ value: option.id, label: option.label }))}
        onChange={(id) => onThemeChange(mode, id)}
      />
    </Group>

    <Group title="Reading">
      <Segmented
        label="Reading width"
        value={presets.width}
        dataAttributes={{ "data-preset-axis": "width" }}
        options={WIDTH_PRESETS.map((preset) => ({
          value: preset,
          label: WIDTH_LABELS[preset],
          content: <WidthGlyph lines={WIDTH_GLYPHS[preset]} />,
        }))}
        onChange={(value) => onPresetChange("width", value)}
      />
      <Segmented
        label="Font scale"
        value={presets.scale}
        dataAttributes={{ "data-preset-axis": "scale" }}
        options={SCALE_PRESETS.map((preset) => ({
          value: preset,
          label: SCALE_LABELS[preset],
          content: (
            <span className={`preview-scale-glyph preview-scale-glyph--${preset}`}>
              {SCALE_GLYPHS[preset]}
            </span>
          ),
        }))}
        onChange={(value) => onPresetChange("scale", value)}
      />
    </Group>
  </>
);
