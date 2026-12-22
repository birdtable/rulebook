import { accountErrors } from "./errors/account";
import { addressErrors } from "./errors/address";
import { alertErrors } from "./errors/alert";
import { attachmentErrors } from "./errors/attachment";
import { auditErrors } from "./errors/audit";
import { backupErrors } from "./errors/backup";
import { balanceErrors } from "./errors/balance";
import { batchErrors } from "./errors/batch";
import { branchErrors } from "./errors/branch";
import { budgetErrors } from "./errors/budget";
import { calendarErrors } from "./errors/calendar";
import { cardErrors } from "./errors/card";
import { categoryErrors } from "./errors/category";
import { clientErrors } from "./errors/client";
import { commentErrors } from "./errors/comment";
import { contactErrors } from "./errors/contact";
import { contractErrors } from "./errors/contract";
import { couponErrors } from "./errors/coupon";
import { currencyErrors } from "./errors/currency";
import { customerErrors } from "./errors/customer";
import { deliveryErrors } from "./errors/delivery";
import { deviceErrors } from "./errors/device";
import { discountErrors } from "./errors/discount";
import { documentErrors } from "./errors/document";
import { draftErrors } from "./errors/draft";
import { entryErrors } from "./errors/entry";
import { estimateErrors } from "./errors/estimate";
import { eventErrors } from "./errors/event";
import { expenseErrors } from "./errors/expense";
import { exportErrors } from "./errors/export";
import { folderErrors } from "./errors/folder";
import { groupErrors } from "./errors/group";
import { importErrors } from "./errors/import";
import { invoiceErrors } from "./errors/invoice";
import { labelErrors } from "./errors/label";
import { ledgerErrors } from "./errors/ledger";
import { memberErrors } from "./errors/member";
import { messageErrors } from "./errors/message";
import { orderErrors } from "./errors/order";
import { paymentErrors } from "./errors/payment";

export const errorMessages = {
  ...accountErrors,
  ...addressErrors,
  ...alertErrors,
  ...attachmentErrors,
  ...auditErrors,
  ...backupErrors,
  ...balanceErrors,
  ...batchErrors,
  ...branchErrors,
  ...budgetErrors,
  ...calendarErrors,
  ...cardErrors,
  ...categoryErrors,
  ...clientErrors,
  ...commentErrors,
  ...contactErrors,
  ...contractErrors,
  ...couponErrors,
  ...currencyErrors,
  ...customerErrors,
  ...deliveryErrors,
  ...deviceErrors,
  ...discountErrors,
  ...documentErrors,
  ...draftErrors,
  ...entryErrors,
  ...estimateErrors,
  ...eventErrors,
  ...expenseErrors,
  ...exportErrors,
  ...folderErrors,
  ...groupErrors,
  ...importErrors,
  ...invoiceErrors,
  ...labelErrors,
  ...ledgerErrors,
  ...memberErrors,
  ...messageErrors,
  ...orderErrors,
  ...paymentErrors,
};
