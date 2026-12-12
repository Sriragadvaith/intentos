import { portals, type PortalId } from "./portals";
import { demoWorkflow, type Workflow } from "./workflow";

export interface WorkflowTemplateMeta {
  id: string;
  name: string;
  industry: string;
  portal: PortalId;
  description: string;
  staticOverrides?: Record<string, string>;
}

export const workflowTemplates: WorkflowTemplateMeta[] = [
  {
    id: "bulk-product-listing",
    name: "Bulk product listing",
    industry: "E-commerce",
    portal: "ecommerce",
    description: "Publish catalog items with prices, quantities, categories, and descriptions.",
  },
  {
    id: "product-price-updates",
    name: "Product price updates",
    industry: "E-commerce",
    portal: "ecommerce",
    description: "Publish catalog price updates across storefront categories.",
    staticOverrides: { category: "Computing" },
  },
  {
    id: "pharmacy-stock-entry",
    name: "Pharmacy stock entry",
    industry: "Pharmacy Administration",
    portal: "pharmacy",
    description: "Administrative batch & supplier inventory logging (non-clinical).",
  },
  {
    id: "medicine-expiry-reporting",
    name: "Medicine expiry reporting",
    industry: "Pharmacy Administration",
    portal: "pharmacy",
    description: "Track expiring vault stock batches by supplier and date.",
    staticOverrides: { supplier: "BioLogistics" },
  },
  {
    id: "shipment-registration",
    name: "Shipment registration",
    industry: "Logistics",
    portal: "logistics",
    description: "Register dispatch waybills, destinations, weights, and delivery state.",
  },
  {
    id: "employee-onboarding",
    name: "Employee onboarding",
    industry: "Human Resources",
    portal: "hr",
    description: "Create verified staff onboarding records with department and start date.",
  },
  {
    id: "student-registration",
    name: "Student registration",
    industry: "Education",
    portal: "students",
    description: "Enroll students in academic programs and terms.",
  },
  {
    id: "inventory-management",
    name: "Inventory management",
    industry: "Warehouse & Retail",
    portal: "inventory",
    description: "Create warehouse stock records by SKU and category.",
  },
  {
    id: "facility-reservation",
    name: "Lab facility booking",
    industry: "Enterprise Operations",
    portal: "facilities",
    description: "Standard-HTML lab reservation with safety confirmation checkbox.",
  },
];

export function instantiateTemplate(templateId: string): Workflow {
  const template = workflowTemplates.find((t) => t.id === templateId);
  if (!template) {
    return demoWorkflow("ecommerce");
  }
  return demoWorkflow(template.portal, {
    title: `${template.name} · ${portals[template.portal].industry}`,
    intent: template.description,
    staticOverrides: template.staticOverrides,
  });
}
