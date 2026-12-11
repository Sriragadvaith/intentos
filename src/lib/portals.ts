import { z } from "zod";

export const portalId = z.enum(["students", "inventory", "facilities"]);
export type PortalId = z.infer<typeof portalId>;
export type Variant = "original" | "changed";

export interface Field {
  key: string;
  label: string;
  changedLabel: string;
  type: "text" | "email" | "number" | "select" | "checkbox";
  options?: string[];
  placeholder?: string;
}

interface Portal {
  title: string;
  description: string;
  entity: string;
  primary: string;
  generalized?: boolean;
  fields: Field[];
  originalButton: string;
  changedButton: string;
  values: z.ZodType<Record<string, string>>;
  example: Record<string, string>;
  staticField: string;
}

const text = z.string().trim().min(1).max(120);
const programs = ["Computer Science", "Design", "Business"];
const terms = ["Fall 2026", "Spring 2027"];
const categories = ["Electronics", "Office", "Lab"];
const warehouses = ["North", "Central", "South"];
const rooms = ["Cleanroom A", "Robotics Bay", "Optics Lab"];

export const portals: Record<PortalId, Portal> = {
  students: {
    title: "Student registration",
    description: "Enroll students in a program and academic term.",
    entity: "registration",
    primary: "email",
    fields: [
      { key: "name", label: "Full name", changedLabel: "Student name", type: "text" },
      { key: "email", label: "Email address", changedLabel: "Student email", type: "email" },
      { key: "program", label: "Program", changedLabel: "Course of study", type: "select", options: programs },
      { key: "term", label: "Academic term", changedLabel: "Entry term", type: "select", options: terms },
    ],
    originalButton: "Register student",
    changedButton: "Confirm enrollment",
    values: z.strictObject({
      name: text,
      email: z.email().max(120).transform((value) => value.toLowerCase()),
      program: z.enum(programs),
      term: z.enum(terms),
    }),
    example: { name: "Demo Student", email: "demonstration@example.test", program: "Design", term: "Fall 2026" },
    staticField: "term",
  },
  inventory: {
    title: "Inventory management",
    description: "Create stock records by SKU and warehouse.",
    entity: "stock record",
    primary: "sku",
    fields: [
      { key: "sku", label: "SKU", changedLabel: "Stock code", type: "text" },
      { key: "product", label: "Product name", changedLabel: "Item title", type: "text" },
      { key: "quantity", label: "Quantity", changedLabel: "Units on hand", type: "number" },
      { key: "category", label: "Category", changedLabel: "Stock category", type: "select", options: categories },
      { key: "warehouse", label: "Warehouse", changedLabel: "Storage site", type: "select", options: warehouses },
    ],
    originalButton: "Add inventory",
    changedButton: "Save stock entry",
    values: z.strictObject({
      sku: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/i).transform((value) => value.toUpperCase()),
      product: text,
      quantity: z.string().regex(/^[0-9]{1,5}$/).transform((value) => String(Number(value))),
      category: z.enum(categories),
      warehouse: z.enum(warehouses),
    }),
    example: { sku: "DEMO-001", product: "Demonstration cable", quantity: "4", category: "Electronics", warehouse: "North" },
    staticField: "warehouse",
  },
  facilities: {
    title: "Lab facility booking",
    description: "Reserve shared campus labs using standard HTML form semantics without custom test attributes.",
    entity: "facility booking",
    primary: "booking_id",
    generalized: true,
    fields: [
      { key: "booking_id", label: "Booking code", changedLabel: "Reservation reference", type: "text", placeholder: "LAB-2026-01" },
      { key: "requester", label: "Requester name", changedLabel: "Lead researcher", type: "text", placeholder: "Dr. Ada Lovelace" },
      { key: "room", label: "Facility room", changedLabel: "Lab bay", type: "select", options: rooms },
      { key: "booking_date", label: "Session date", changedLabel: "Scheduled date", type: "text", placeholder: "2026-12-20" },
      { key: "safety_confirmed", label: "Safety briefing completed", changedLabel: "Lab safety verified", type: "checkbox" },
    ],
    originalButton: "Reserve facility",
    changedButton: "Confirm lab reservation",
    values: z.strictObject({
      booking_id: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/i).transform((value) => value.toUpperCase()),
      requester: text,
      room: z.enum(rooms),
      booking_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
      safety_confirmed: z.enum(["true", "false"]),
    }),
    example: {
      booking_id: "FAC-001",
      requester: "Demo Researcher",
      room: "Robotics Bay",
      booking_date: "2026-12-20",
      safety_confirmed: "true",
    },
    staticField: "safety_confirmed",
  },
};

export function portalPath(id: PortalId) {
  return `/demo/${id}` as const;
}

export function elementId(id: PortalId, field: string, variant: Variant) {
  if (id === "facilities") {
    return variant === "original" ? `facility-${field}` : `lab-v2-${field}-ctrl`;
  }
  return variant === "original" ? `${id}-${field}` : `entry-${field}-${id}`;
}
