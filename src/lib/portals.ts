import { z } from "zod";

export const portalId = z.enum(["students", "inventory"]);
export type PortalId = z.infer<typeof portalId>;
export type Variant = "original" | "changed";

export interface Field {
  key: string;
  label: string;
  changedLabel: string;
  type: "text" | "email" | "number" | "select";
  options?: string[];
}

interface Portal {
  title: string;
  description: string;
  entity: string;
  primary: string;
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
      name: text, email: z.email().max(120).transform((value) => value.toLowerCase()),
      program: z.enum(programs), term: z.enum(terms),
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
      category: z.enum(categories), warehouse: z.enum(warehouses),
    }),
    example: { sku: "DEMO-001", product: "Demonstration cable", quantity: "4", category: "Electronics", warehouse: "North" },
    staticField: "warehouse",
  },
};

export function portalPath(id: PortalId) {
  return `/demo/${id}` as const;
}

export function elementId(id: PortalId, field: string, variant: Variant) {
  return variant === "original" ? `${id}-${field}` : `entry-${field}-${id}`;
}
