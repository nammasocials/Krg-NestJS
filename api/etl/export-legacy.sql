-- Export of the old NSinvoiceBilling database for `pnpm db:import`.
-- Run each SELECT and save its single-cell result as the named file (see etl/README.md).
-- FOR JSON PATH writes varbinary columns (logos, e-way bills) as base64 text, which the importer reads.

USE NSinvoiceBilling;
GO

-- InvUser.json
SELECT CONVERT(varchar(36), UserCode) AS UserCode, Username, [Password], FullName, UserType,
       CONVERT(varchar(23), CreatedOn, 126) AS CreatedOn
FROM InvUser FOR JSON PATH;

-- InvCustomers.json
SELECT CONVERT(varchar(36), CustomerCode) AS CustomerCode, CustomerName, CustomerEmail, ContactNo, SecnContactNo,
       CustomerAddress, GST, CustomerLogo, CustomerLogoMime,
       CONVERT(varchar(23), CreatedOn, 126) AS CreatedOn, CONVERT(varchar(36), CreatedBy) AS CreatedBy
FROM InvCustomers FOR JSON PATH;

-- InvProducts.json  (use the column list that matches your table: UnitType exists only in the newer script)
SELECT CONVERT(varchar(36), ProductCode) AS ProductCode, ProductName, UnitType, UnitCost, HSNCode,
       CentralGstPer, StateGstPer, CurrentStock, ProductLogo, ProductLogoMime, isActive,
       CONVERT(varchar(23), CreatedOn, 126) AS CreatedOn, CONVERT(varchar(36), CreatedBy) AS CreatedBy
FROM InvProducts FOR JSON PATH;

-- InvProducts_Stock.json
SELECT CONVERT(varchar(36), StockTnxId) AS StockTnxId, CONVERT(varchar(36), ProductCode) AS ProductCode,
       Quantity, TxnType, CONVERT(varchar(23), CreatedOn, 126) AS CreatedOn, CONVERT(varchar(36), CreatedBy) AS CreatedBy
FROM InvProducts_Stock FOR JSON PATH;

-- InvInvoice.json
SELECT CONVERT(varchar(36), InvoiceCode) AS InvoiceCode, InvoiceNo, CONVERT(varchar(36), CustomerCode) AS CustomerCode,
       isEwayBillAvailable, EWayBillLogo, EWayBillLogoMime, GST, TotalCost,
       CONVERT(varchar(23), CreatedOn, 126) AS CreatedOn, CONVERT(varchar(36), CreatedBy) AS CreatedBy
FROM InvInvoice FOR JSON PATH;

-- InvInvoice_Items.json
SELECT CONVERT(varchar(36), ItemCode) AS ItemCode, CONVERT(varchar(36), InvoiceCode) AS InvoiceCode,
       CONVERT(varchar(36), ProductCode) AS ProductCode, UnitCost, Quantity, Cost, HSNCode,
       CentralGst, CentralGstAmount, StateGst, StateGstAmount, NetProductAmount
FROM InvInvoice_Items FOR JSON PATH;
