import { z } from "zod";

export const demoPortalIds = ["students", "inventory", "facilities", "ecommerce", "pharmacy", "logistics", "hr"] as const;
export const portalId = z.enum(demoPortalIds);
export type PortalId = z.infer<typeof portalId>;
export type Variant = "original" | "changed";

export type UniversalFieldType =
  | "text"
  | "email"
  | "number"
  | "currency"
  | "date"
  | "boolean"
  | "select"
  | "checkbox"
  | "textarea"
  | "identifier";

export interface Field {
  key: string;
  label: string;
  changedLabel: string;
  type: "text" | "email" | "number" | "select" | "checkbox" | "date" | "textarea";
  semanticType?: UniversalFieldType;
  options?: string[];
  placeholder?: string;
  required?: boolean;
}

export interface Portal {
  id: PortalId;
  industry: string;
  title: string;
  description: string;
  entity: string;
  primary: string;
  generalized?: boolean;
  layoutStyle?: "standard" | "ecommerce-sections" | "pharmacy-admin" | "logistics-dispatch" | "hr-onboarding";
  disclaimer?: string;
  fields: Field[];
  originalButton: string;
  changedButton: string;
  values: z.ZodType<Record<string, string>>;
  example: Record<string, string>;
  staticField: string;
}

/**
 * Industry-independent field validator builder so core automation does not
 * depend on hardcoded domain schemas.
 */
export function buildRecordValidator(fields: Field[], primaryKey: string): z.ZodType<Record<string, string>> {
  const shape: Record<string, z.ZodType<string>> = {};
  for (const field of fields) {
    const type = field.semanticType ?? field.type;
    let schema: z.ZodType<string>;
    if (field.options?.length) {
      schema = z.enum(field.options as [string, ...string[]]);
    } else if (type === "email") {
      schema = z.email().max(120).transform((v) => v.toLowerCase());
    } else if (type === "identifier") {
      schema = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/i, "Use alphanumeric/hyphen identifier").transform((v) => v.toUpperCase());
    } else if (type === "number") {
      schema = z.string().trim().regex(/^[0-9]{1,6}$/, "Use non-negative integer").transform((v) => String(Number(v)));
    } else if (type === "currency") {
      schema = z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/, "Use valid currency amount").transform((v) => Number(v).toFixed(2));
    } else if (type === "date") {
      schema = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format");
    } else if (type === "checkbox" || type === "boolean") {
      schema = z.enum(["true", "false"]);
    } else if (type === "textarea") {
      schema = z.string().trim().min(1).max(300);
    } else {
      schema = z.string().trim().min(1).max(120);
    }
    shape[field.key] = schema;
  }
  if (!shape[primaryKey]) {
    shape[primaryKey] = z.string().trim().min(1).max(120);
  }
  return z.strictObject(shape);
}

const studentFields: Field[] = [
  { key: "name", label: "Full name", changedLabel: "Student name", type: "text", semanticType: "text" },
  { key: "email", label: "Email address", changedLabel: "Student email", type: "email", semanticType: "email" },
  { key: "program", label: "Program", changedLabel: "Course of study", type: "select", semanticType: "select", options: ["Computer Science", "Design", "Business"] },
  { key: "term", label: "Academic term", changedLabel: "Entry term", type: "select", semanticType: "select", options: ["Fall 2026", "Spring 2027"] },
];

const inventoryFields: Field[] = [
  { key: "sku", label: "SKU", changedLabel: "Stock code", type: "text", semanticType: "identifier" },
  { key: "product", label: "Product name", changedLabel: "Item title", type: "text", semanticType: "text" },
  { key: "quantity", label: "Quantity", changedLabel: "Units on hand", type: "number", semanticType: "number" },
  { key: "category", label: "Category", changedLabel: "Stock category", type: "select", semanticType: "select", options: ["Electronics", "Office", "Lab"] },
  { key: "warehouse", label: "Warehouse", changedLabel: "Storage site", type: "select", semanticType: "select", options: ["North", "Central", "South"] },
];

const facilitiesFields: Field[] = [
  { key: "booking_id", label: "Booking code", changedLabel: "Reservation reference", type: "text", semanticType: "identifier", placeholder: "LAB-2026-01" },
  { key: "requester", label: "Requester name", changedLabel: "Lead researcher", type: "text", semanticType: "text", placeholder: "Dr. Ada Lovelace" },
  { key: "room", label: "Facility room", changedLabel: "Lab bay", type: "select", semanticType: "select", options: ["Cleanroom A", "Robotics Bay", "Optics Lab"] },
  { key: "booking_date", label: "Session date", changedLabel: "Scheduled date", type: "text", semanticType: "date", placeholder: "2026-12-20" },
  { key: "safety_confirmed", label: "Safety briefing completed", changedLabel: "Lab safety verified", type: "checkbox", semanticType: "checkbox" },
];

const ecommerceFields: Field[] = [
  { key: "product_id", label: "Product identifier", changedLabel: "Catalog SKU", type: "text", semanticType: "identifier", placeholder: "ECOM-1001" },
  { key: "product_name", label: "Product name", changedLabel: "Listing title", type: "text", semanticType: "text", placeholder: "Studio Headphones" },
  { key: "category", label: "Category", changedLabel: "Store department", type: "select", semanticType: "select", options: ["Audio", "Accessories", "Computing", "Home"] },
  { key: "price", label: "Price", changedLabel: "Unit price (USD)", type: "number", semanticType: "currency", placeholder: "149.99" },
  { key: "quantity", label: "Quantity", changedLabel: "Available units", type: "number", semanticType: "number", placeholder: "25" },
  { key: "description", label: "Description", changedLabel: "Catalog summary", type: "textarea", semanticType: "textarea", placeholder: "Noise-cancelling studio monitor headphones" },
];

const pharmacyFields: Field[] = [
  { key: "batch_number", label: "Batch number", changedLabel: "Lot identifier", type: "text", semanticType: "identifier", placeholder: "BATCH-2026-01" },
  { key: "medicine_name", label: "Medicine name", changedLabel: "Formulation title", type: "text", semanticType: "text", placeholder: "Saline Solution 0.9%" },
  { key: "expiry_date", label: "Expiry date", changedLabel: "Expiration date", type: "date", semanticType: "date" },
  { key: "stock_quantity", label: "Stock quantity", changedLabel: "Units in vault", type: "number", semanticType: "number", placeholder: "120" },
  { key: "supplier", label: "Supplier", changedLabel: "Distributor", type: "select", semanticType: "select", options: ["MedSupply Corp", "BioLogistics", "Apex Pharma Distribution"] },
];

const logisticsFields: Field[] = [
  { key: "shipment_id", label: "Shipment identifier", changedLabel: "Waybill code", type: "text", semanticType: "identifier", placeholder: "SHP-9001" },
  { key: "destination", label: "Destination", changedLabel: "Delivery hub", type: "text", semanticType: "text", placeholder: "Seattle Distribution Center" },
  { key: "package_weight", label: "Package weight", changedLabel: "Gross weight (kg)", type: "number", semanticType: "currency", placeholder: "12.50" },
  { key: "delivery_status", label: "Delivery status", changedLabel: "Dispatch state", type: "select", semanticType: "select", options: ["Queued", "In Transit", "Out for Delivery", "Delivered"] },
];

const hrFields: Field[] = [
  { key: "employee_id", label: "Employee identifier", changedLabel: "Staff ID", type: "text", semanticType: "identifier", placeholder: "EMP-501" },
  { key: "employee_name", label: "Employee name", changedLabel: "Full legal name", type: "text", semanticType: "text", placeholder: "Jordan Rivera" },
  { key: "department", label: "Department", changedLabel: "Business unit", type: "select", semanticType: "select", options: ["Engineering", "Operations", "Finance", "People"] },
  { key: "designation", label: "Designation", changedLabel: "Job title", type: "text", semanticType: "text", placeholder: "Systems Engineer" },
  { key: "joining_date", label: "Joining date", changedLabel: "Start date", type: "date", semanticType: "date" },
];

export const portals: Record<PortalId, Portal> = {
  students: {
    id: "students",
    industry: "Education",
    title: "Student registration",
    description: "Enroll students in a program and academic term.",
    entity: "registration",
    primary: "email",
    layoutStyle: "standard",
    fields: studentFields,
    originalButton: "Register student",
    changedButton: "Confirm enrollment",
    values: buildRecordValidator(studentFields, "email"),
    example: { name: "Demo Student", email: "demonstration@example.test", program: "Design", term: "Fall 2026" },
    staticField: "term",
  },
  inventory: {
    id: "inventory",
    industry: "Warehouse & Retail",
    title: "Inventory management",
    description: "Create stock records by SKU and warehouse.",
    entity: "stock record",
    primary: "sku",
    layoutStyle: "standard",
    fields: inventoryFields,
    originalButton: "Add inventory",
    changedButton: "Save stock entry",
    values: buildRecordValidator(inventoryFields, "sku"),
    example: { sku: "DEMO-001", product: "Demonstration cable", quantity: "4", category: "Electronics", warehouse: "North" },
    staticField: "warehouse",
  },
  facilities: {
    id: "facilities",
    industry: "Enterprise Operations",
    title: "Lab facility booking",
    description: "Reserve shared campus labs using standard HTML form semantics without custom attributes.",
    entity: "facility booking",
    primary: "booking_id",
    generalized: true,
    layoutStyle: "standard",
    fields: facilitiesFields,
    originalButton: "Reserve facility",
    changedButton: "Confirm lab reservation",
    values: buildRecordValidator(facilitiesFields, "booking_id"),
    example: { booking_id: "FAC-001", requester: "Demo Researcher", room: "Robotics Bay", booking_date: "2026-12-20", safety_confirmed: "true" },
    staticField: "safety_confirmed",
  },
  ecommerce: {
    id: "ecommerce",
    industry: "E-commerce",
    title: "E-commerce catalog",
    description: "Publish and update storefront products using standard HTML sections and textareas.",
    entity: "product listing",
    primary: "product_id",
    generalized: true,
    layoutStyle: "ecommerce-sections",
    fields: ecommerceFields,
    originalButton: "Publish product",
    changedButton: "Save catalog item",
    values: buildRecordValidator(ecommerceFields, "product_id"),
    example: { product_id: "ECOM-001", product_name: "Acoustic Desk Mic", category: "Audio", price: "129.99", quantity: "18", description: "USB condenser microphone for studio capture" },
    staticField: "category",
  },
  pharmacy: {
    id: "pharmacy",
    industry: "Pharmacy Administration",
    title: "Pharmacy stock administration",
    description: "Administrative stock and batch intake tracking (no prescribing or clinical decisions).",
    entity: "inventory receipt",
    primary: "batch_number",
    generalized: true,
    layoutStyle: "pharmacy-admin",
    disclaimer: "Administrative stock tracking only. Never automate prescribing, dispensing, or clinical decisions.",
    fields: pharmacyFields,
    originalButton: "Log stock batch",
    changedButton: "Confirm vault receipt",
    values: buildRecordValidator(pharmacyFields, "batch_number"),
    example: { batch_number: "LOT-001", medicine_name: "Sterile Saline 500ml", expiry_date: "2027-06-30", stock_quantity: "80", supplier: "MedSupply Corp" },
    staticField: "supplier",
  },
  logistics: {
    id: "logistics",
    industry: "Logistics",
    title: "Shipment dispatch",
    description: "Register freight consignments, package weights, and dispatch status.",
    entity: "shipment receipt",
    primary: "shipment_id",
    generalized: true,
    layoutStyle: "logistics-dispatch",
    fields: logisticsFields,
    originalButton: "Register shipment",
    changedButton: "Confirm dispatch waybill",
    values: buildRecordValidator(logisticsFields, "shipment_id"),
    example: { shipment_id: "SHP-001", destination: "Portland Hub", package_weight: "8.40", delivery_status: "Queued" },
    staticField: "delivery_status",
  },
  hr: {
    id: "hr",
    industry: "Human Resources",
    title: "Employee onboarding",
    description: "Create verified onboarding administrative records by employee identifier and department.",
    entity: "onboarding receipt",
    primary: "employee_id",
    generalized: true,
    layoutStyle: "hr-onboarding",
    fields: hrFields,
    originalButton: "Onboard employee",
    changedButton: "Complete staff record",
    values: buildRecordValidator(hrFields, "employee_id"),
    example: { employee_id: "EMP-001", employee_name: "Taylor Brooks", department: "Engineering", designation: "Platform Engineer", joining_date: "2027-01-15" },
    staticField: "department",
  },
};

export function portalPath(id: PortalId) {
  return `/demo/${id}` as const;
}

export function elementId(id: PortalId, field: string, variant: Variant) {
  if (portals[id]?.generalized) {
    return variant === "original" ? `${id}-${field}` : `gen-${id}-${field}-v2`;
  }
  return variant === "original" ? `${id}-${field}` : `entry-${field}-${id}`;
}
