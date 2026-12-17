"use client";
import { useState } from "react";

type Option = { id: string; name: string; configurationMode?: "LEGACY" | "NETWORK" };

export function ProductChoiceSelect({ label, empty, rows, value, onChange }: {
  label: string; empty: string; rows: Option[]; value: string; onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const searchable = rows.length > 100;
  const term = searchable ? query.trim().normalize("NFKC").toLowerCase() : "";
  const visible = term ? rows.filter(row => row.name.normalize("NFKC").toLowerCase().includes(term)) : rows;
  const current = value && rows.find(row => row.id === value);
  const pinned = current && !visible.includes(current) ? current : null;
  const option = (row: Option) => <option key={row.id} value={row.id}>
    {row.name}{row.configurationMode === "LEGACY" ? " — عادي (CUSTOM)" : ""}
  </option>;
  return <>
    {searchable && <input type="search" dir="auto" aria-label={"بحث في " + label}
      placeholder="ابحث عن صنف…" value={query} onChange={event => setQuery(event.target.value)}
      onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />}
    <label>{label}<select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{empty}</option>
      {pinned && option(pinned)}
      {visible.map(option)}
      {!visible.length && term && <option disabled>لا توجد نتائج مطابقة.</option>}
    </select></label>
  </>;
}
