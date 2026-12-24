import { accountErrors } from "./errors/account.js";
import { addressErrors } from "./errors/address.js";
import { alertErrors } from "./errors/alert.js";
import { attachmentErrors } from "./errors/attachment.js";
import { auditErrors } from "./errors/audit.js";
import { backupErrors } from "./errors/backup.js";
import { balanceErrors } from "./errors/balance.js";
import { batchErrors } from "./errors/batch.js";
import { branchErrors } from "./errors/branch.js";
import { budgetErrors } from "./errors/budget.js";
import { calendarErrors } from "./errors/calendar.js";
import { cardErrors } from "./errors/card.js";
import { categoryErrors } from "./errors/category.js";
import { clientErrors } from "./errors/client.js";
import { commentErrors } from "./errors/comment.js";
import { contactErrors } from "./errors/contact.js";
import { contractErrors } from "./errors/contract.js";
import { couponErrors } from "./errors/coupon.js";
import { currencyErrors } from "./errors/currency.js";
import { customerErrors } from "./errors/customer.js";
import { deliveryErrors } from "./errors/delivery.js";
import { deviceErrors } from "./errors/device.js";
import { discountErrors } from "./errors/discount.js";
import { documentErrors } from "./errors/document.js";
import { draftErrors } from "./errors/draft.js";
import { entryErrors } from "./errors/entry.js";
import { estimateErrors } from "./errors/estimate.js";
import { eventErrors } from "./errors/event.js";
import { expenseErrors } from "./errors/expense.js";
import { exportErrors } from "./errors/export.js";
import { folderErrors } from "./errors/folder.js";
import { groupErrors } from "./errors/group.js";
import { importErrors } from "./errors/import.js";
import { invoiceErrors } from "./errors/invoice.js";
import { labelErrors } from "./errors/label.js";
import { ledgerErrors } from "./errors/ledger.js";
import { memberErrors } from "./errors/member.js";
import { messageErrors } from "./errors/message.js";
import { orderErrors } from "./errors/order.js";
import { paymentErrors } from "./errors/payment.js";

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
