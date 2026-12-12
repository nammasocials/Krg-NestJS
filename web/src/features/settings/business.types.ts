export interface BusinessProfile {
  name: string;
  gstin: string;
  stateCode: string;
  address: string;
  invoicePrefix: string;
  invoiceNumberTemplate: string;
  invoiceFooter?: string;
  setName?: string;
  setSize?: number;
  logo?: { mime: string; size: number };
}

export interface BusinessProfileInput {
  name: string;
  gstin: string;
  address: string;
  invoicePrefix: string;
  /** Left out = keep the current one. */
  invoiceNumberTemplate?: string;
  invoiceFooter?: string;
  setName?: string;
  setSize?: number;
}
