import { SelectField, TextField } from "@nook/ui";
import { useState } from "react";

import { type AuditFilters, auditAreas, workspaceAreas } from "../../lib/audit";

/** A text filter that applies when the user presses Enter or leaves it. */
function TextFilter({
  label,
  value,
  placeholder,
  type = "text",
  list,
  onApply,
}: {
  label: string;
  value: string;
  placeholder: string;
  type?: string;
  list?: string;
  onApply: (v: string) => void;
}) {
  // Keyed on value by its callers: a new value (a cleared filter, a shared
  // link) starts a fresh draft.
  const [draft, setDraft] = useState(value);
  const apply = () => {
    if (draft.trim() !== value) onApply(draft.trim());
  };
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        apply();
      }}
    >
      <TextField
        label={label}
        type={type}
        value={draft}
        placeholder={placeholder}
        list={list}
        autoComplete="off"
        spellCheck={false}
        onChange={(ev) => {
          setDraft(ev.target.value);
        }}
        onBlur={apply}
      />
    </form>
  );
}

/** The audit log's filters: the workspace, a person, an action, an app and dates. */
export function AuditFilterBar({
  filters,
  scope,
  instance,
  workspaces,
  onChange,
}: {
  filters: AuditFilters;
  scope: string;
  instance: boolean;
  workspaces: readonly { slug: string; name: string }[];
  onChange: (changes: Partial<AuditFilters>) => void;
}) {
  // A workspace's log holds only workspace actions; the installation's
  // log holds all of them.
  const areas =
    instance && scope === "" ? auditAreas : auditAreas.filter((a) => workspaceAreas.includes(a.area));
  return (
    // Two to a row on a phone, so the entries start on the first screen.
    <div className="mb-6 grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 lg:grid-cols-3 2xl:grid-cols-6">
      {instance ? (
        <>
          <TextFilter
            key={filters.workspace}
            label="Workspace"
            value={filters.workspace}
            placeholder="All workspaces"
            list="audit-workspaces"
            onApply={(v) => {
              onChange({ workspace: v.toLowerCase() });
            }}
          />
          <datalist id="audit-workspaces">
            {workspaces.map((w) => (
              <option key={w.slug} value={w.slug}>
                {w.name}
              </option>
            ))}
          </datalist>
        </>
      ) : (
        <SelectField
          label="Workspace"
          value={scope}
          onChange={(ev) => {
            onChange({ workspace: ev.target.value });
          }}
        >
          {workspaces.map((w) => (
            <option key={w.slug} value={w.slug}>
              {w.name}
            </option>
          ))}
        </SelectField>
      )}
      <TextFilter
        key={filters.actor}
        label="Person"
        type="email"
        value={filters.actor}
        placeholder="Email address"
        onApply={(v) => {
          onChange({ actor: v });
        }}
      />
      <SelectField
        label="Action"
        value={filters.action}
        onChange={(ev) => {
          onChange({ action: ev.target.value });
        }}
      >
        <option value="">All actions</option>
        {areas.map((a) => (
          <optgroup key={a.area} label={a.label}>
            <option value={a.area}>All of {a.label.toLowerCase()}</option>
            {Object.entries(a.actions).map(([action, label]) => (
              <option key={action} value={action}>
                {label}
              </option>
            ))}
          </optgroup>
        ))}
      </SelectField>
      <TextFilter
        key={filters.app}
        label="App"
        value={filters.app}
        placeholder="e.g. leave-tracker"
        onApply={(v) => {
          onChange({ app: v.toLowerCase() });
        }}
      />
      <TextField
        label="From"
        type="date"
        value={filters.from}
        max={filters.to || undefined}
        onChange={(ev) => {
          onChange({ from: ev.target.value });
        }}
      />
      <TextField
        label="To"
        type="date"
        value={filters.to}
        min={filters.from || undefined}
        onChange={(ev) => {
          onChange({ to: ev.target.value });
        }}
      />
    </div>
  );
}
