import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';

/**
 * Idempotently drops legacy unique indexes on Invoice and Payment collections
 * that were replaced by category-/status-scoped partial unique indexes.
 */
export async function reconcileFinanceIndexes(): Promise<void> {
  try {
    const invoiceIndexes = await Invoice.collection.indexes();
    const legacyInvoiceIdx = invoiceIndexes.find(
      (idx) =>
        idx.name === 'schoolId_1_studentId_1_academicYearId_1_termName_1' &&
        (idx.partialFilterExpression as Record<string, unknown> | undefined)?.category !== 'TERM_FEE',
    );
    if (legacyInvoiceIdx?.name) {
      await Invoice.collection.dropIndex(legacyInvoiceIdx.name);
      console.log(`🧹 Dropped legacy Invoice index: ${legacyInvoiceIdx.name}`);
    }
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code !== 26) {
      console.warn('⚠️  Could not reconcile Invoice indexes:', (err as Error).message);
    }
  }

  try {
    const paymentIndexes = await Payment.collection.indexes();
    const legacyPaymentIdx = paymentIndexes.find(
      (idx) => idx.name === 'schoolId_1_reference_1' && !idx.partialFilterExpression,
    );
    if (legacyPaymentIdx?.name) {
      await Payment.collection.dropIndex(legacyPaymentIdx.name);
      console.log(`🧹 Dropped legacy Payment index: ${legacyPaymentIdx.name}`);
    }
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code !== 26) {
      console.warn('⚠️  Could not reconcile Payment indexes:', (err as Error).message);
    }
  }
}
