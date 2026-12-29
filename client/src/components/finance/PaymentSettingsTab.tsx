'use client';

import { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  PhoneCall,
  Plus,
  Save,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { financeApi, getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  PAYMENT_ACCOUNT_TYPES,
  PAYMENT_ACCOUNT_TYPE_LABELS,
  type FinanceSettings,
  type PaymentAccount,
  type PaymentAccountType,
} from '@/types';

const DEFAULT_INSTRUCTIONS =
  "After paying via M-Pesa or Bank, forward the confirmation SMS or deposit slip to our Accounts Office with your child's name and Admission Number. Your balance will be updated within 24 hours.";

function makeBlankAccount(): PaymentAccount {
  return {
    type: 'MPESA_PAYBILL',
    label: '',
    bankOrProvider: 'Safaricom M-Pesa',
    accountNumber: '',
    accountName: '',
    branch: '',
    referenceFormat: "Use Learner's Admission Number",
    isActive: true,
  };
}

export function PaymentSettingsTab({
  settings,
  onSaved,
}: {
  settings: FinanceSettings;
  onSaved: (updated: FinanceSettings) => void;
}) {
  const role = useAuthStore((s) => s.user?.role);
  const isSchoolAdmin = role === 'SCHOOL_ADMIN';

  const [accounts, setAccounts] = useState<PaymentAccount[]>(
    () => settings.paymentAccounts.map((a) => ({ ...a })),
  );
  const [officeName, setOfficeName] = useState(
    settings.confirmationContact?.officeName || 'Accounts / Bursar Office',
  );
  const [phone, setPhone] = useState(settings.confirmationContact?.phone ?? '');
  const [whatsapp, setWhatsapp] = useState(settings.confirmationContact?.whatsapp ?? '');
  const [email, setEmail] = useState(settings.confirmationContact?.email ?? '');
  const [officeHours, setOfficeHours] = useState(settings.confirmationContact?.officeHours ?? '');
  const [instructions, setInstructions] = useState(
    settings.confirmationContact?.instructions || DEFAULT_INSTRUCTIONS,
  );
  const [onlinePaymentsEnabled, setOnlinePaymentsEnabled] = useState(
    Boolean(settings.onlinePaymentsEnabled),
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  function updateAccount(index: number, patch: Partial<PaymentAccount>) {
    setAccounts((prev) => prev.map((acc, i) => (i === index ? { ...acc, ...patch } : acc)));
  }

  function removeAccount(index: number) {
    setAccounts((prev) => prev.filter((_, i) => i !== index));
  }

  function handleAddAccount() {
    setAccounts((prev) => [...prev, makeBlankAccount()]);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    for (let i = 0; i < accounts.length; i++) {
      const acc = accounts[i];
      if (!acc.label.trim() || !acc.bankOrProvider.trim() || !acc.accountNumber.trim()) {
        setError(
          `Payment account #${i + 1}: Label, Bank/Provider, and Account/Paybill/Till number are required.`,
        );
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        ...(isSchoolAdmin ? { onlinePaymentsEnabled } : {}),
        paymentAccounts: accounts.map((a) => ({
          ...(a._id ? { _id: a._id } : {}),
          type: a.type,
          label: a.label.trim(),
          bankOrProvider: a.bankOrProvider.trim(),
          accountNumber: a.accountNumber.trim(),
          accountName: a.accountName?.trim() || undefined,
          branch: a.branch?.trim() || undefined,
          referenceFormat: a.referenceFormat?.trim() || undefined,
          isActive: a.isActive,
        })),
        confirmationContact: {
          officeName: officeName.trim() || 'Accounts / Bursar Office',
          phone: phone.trim() || undefined,
          whatsapp: whatsapp.trim() || undefined,
          email: email.trim() || undefined,
          officeHours: officeHours.trim() || undefined,
          instructions: instructions.trim() || DEFAULT_INSTRUCTIONS,
        },
      };
      const res = await financeApi.updateSettings(payload);
      const updated = res.data.settings;
      setAccounts(updated.paymentAccounts.map((a) => ({ ...a })));
      setPhone(updated.confirmationContact?.phone ?? '');
      setWhatsapp(updated.confirmationContact?.whatsapp ?? '');
      setEmail(updated.confirmationContact?.email ?? '');
      setOfficeName(updated.confirmationContact?.officeName || 'Accounts / Bursar Office');
      setOfficeHours(updated.confirmationContact?.officeHours ?? '');
      setInstructions(updated.confirmationContact?.instructions || DEFAULT_INSTRUCTIONS);
      setOnlinePaymentsEnabled(Boolean(updated.onlinePaymentsEnabled));
      setSavedMsg('Payment accounts and parent instructions saved successfully.');
      onSaved(updated);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6" noValidate>
      <ErrorAlert message={error} />

      {savedMsg && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{savedMsg}</span>
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setSavedMsg(null)}>
            <X className="size-4 text-emerald-700" />
          </button>
        </div>
      )}

      {/* Section 1: School Payment Accounts */}
      <Card className="bg-white">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-4 text-primary" /> School Payment Accounts
            </CardTitle>
            <CardDescription className="mt-1">
              List every M-Pesa Paybill, Till, or Bank Account your school collects fees through. Active accounts are shown directly to parents.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" className="self-start sm:self-auto" onClick={handleAddAccount}>
            <Plus className="size-4" /> Add Account
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {accounts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
              <Smartphone className="mx-auto size-7 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-800">No payment accounts added yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Add your school’s M-Pesa Paybill, Till number, or Bank Account so parents know exactly where to pay.
              </p>
              <Button type="button" size="sm" className="mt-4" onClick={handleAddAccount}>
                <Plus className="size-4" /> Add First Payment Account
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {accounts.map((acc, index) => (
                <div
                  key={acc._id ?? `new-${index}`}
                  className={`rounded-lg border p-4 transition-colors ${
                    acc.isActive ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-80'
                  }`}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="font-medium">
                        Account #{index + 1}
                      </Badge>
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={acc.isActive}
                          onChange={(e) => updateAccount(index, { isActive: e.target.checked })}
                          className="size-3.5 rounded border-slate-300 accent-emerald-600"
                        />
                        {acc.isActive ? 'Visible to parents' : 'Hidden'}
                      </label>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove account ${index + 1}`}
                      className="text-slate-400 hover:text-red-600"
                      onClick={() => removeAccount(index)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label>Account Type</Label>
                      <SimpleSelect
                        value={acc.type}
                        onValueChange={(v) => {
                          const nextType = v as PaymentAccountType;
                          updateAccount(index, {
                            type: nextType,
                            ...(nextType === 'MPESA_PAYBILL' || nextType === 'MPESA_TILL'
                              ? { bankOrProvider: acc.bankOrProvider || 'Safaricom M-Pesa' }
                              : {}),
                          });
                        }}
                        options={PAYMENT_ACCOUNT_TYPES.map((t) => ({
                          value: t,
                          label: PAYMENT_ACCOUNT_TYPE_LABELS[t],
                        }))}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Display Label</Label>
                      <Input
                        value={acc.label}
                        onChange={(e) => updateAccount(index, { label: e.target.value })}
                        placeholder="e.g. Tuition Paybill"
                        className="h-10"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Bank / Provider</Label>
                      <Input
                        value={acc.bankOrProvider}
                        onChange={(e) => updateAccount(index, { bankOrProvider: e.target.value })}
                        placeholder="e.g. Equity Bank / Safaricom M-Pesa"
                        className="h-10"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>
                        {acc.type === 'MPESA_PAYBILL'
                          ? 'Paybill Number'
                          : acc.type === 'MPESA_TILL'
                            ? 'Till Number'
                            : 'Account Number'}
                      </Label>
                      <Input
                        value={acc.accountNumber}
                        onChange={(e) => updateAccount(index, { accountNumber: e.target.value })}
                        placeholder={acc.type === 'MPESA_PAYBILL' ? 'e.g. 247247' : 'e.g. 01101234567890'}
                        className="h-10 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Account Name (optional)</Label>
                      <Input
                        value={acc.accountName ?? ''}
                        onChange={(e) => updateAccount(index, { accountName: e.target.value })}
                        placeholder="e.g. MsingiPoa Academy"
                        className="h-10"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Branch (optional)</Label>
                      <Input
                        value={acc.branch ?? ''}
                        onChange={(e) => updateAccount(index, { branch: e.target.value })}
                        placeholder={acc.type === 'BANK' ? 'e.g. Eldoret Branch' : 'N/A for M-Pesa'}
                        className="h-10"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                      <Label>Reference Format Hint for Parents (optional)</Label>
                      <Input
                        value={acc.referenceFormat ?? ''}
                        onChange={(e) => updateAccount(index, { referenceFormat: e.target.value })}
                        placeholder="e.g. Use Learner's Admission Number e.g. KA/2026/045"
                        className="h-10"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Section 2: Confirmation Contact */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PhoneCall className="size-4 text-primary" /> Payment Confirmation Contact
          </CardTitle>
          <CardDescription>
            Help parents confirm M-Pesa messages or bank slips directly with your Bursar or Accounts Office.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fs-office">Office Name</Label>
              <Input
                id="fs-office"
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                placeholder="Accounts / Bursar Office"
                className="h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fs-hours">Office Hours (optional)</Label>
              <Input
                id="fs-hours"
                value={officeHours}
                onChange={(e) => setOfficeHours(e.target.value)}
                placeholder="e.g. Mon–Fri, 8:00 AM – 4:30 PM"
                className="h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fs-phone">Phone Number (optional)</Label>
              <Input
                id="fs-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 0712 345 678"
                className="h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fs-whatsapp">WhatsApp Number (optional)</Label>
              <Input
                id="fs-whatsapp"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="e.g. 0712 345 678"
                className="h-10"
              />
              <p className="text-[11px] text-slate-500">
                Enables a 1-click “Send Proof via WhatsApp” button on the Parent Fee Portal.
              </p>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="fs-email">Accounts Email (optional)</Label>
              <Input
                id="fs-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g. accounts@school.ac.ke"
                className="h-10"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="fs-instructions">Parent Confirmation Instructions</Label>
              <Textarea
                id="fs-instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="min-h-24 text-sm"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Online Payments Flag */}
      <Card className="border-slate-200 bg-slate-50/70">
        <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <CreditCard className="size-4 text-slate-600" /> Online Checkout (Paystack)
            </p>
            <p className="text-xs text-slate-600">
              Keep this disabled while running in Manual-First Bursar mode. When disabled, all “Pay via Paystack” buttons remain completely hidden from both staff and parents.
              {!isSchoolAdmin && (
                <span className="mt-1 block font-medium text-slate-700">
                  Only a School Admin can enable or disable online payments.
                </span>
              )}
            </p>
          </div>
          <label
            className={`flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 ${
              isSchoolAdmin ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
            }`}
          >
            <input
              type="checkbox"
              checked={onlinePaymentsEnabled}
              disabled={!isSchoolAdmin}
              onChange={(e) => setOnlinePaymentsEnabled(e.target.checked)}
              className="size-4 rounded border-slate-300 accent-emerald-600"
            />
            {onlinePaymentsEnabled ? 'Enabled' : 'Disabled'}
          </label>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving} className="h-10 px-6 font-semibold">
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {saving ? 'Saving Settings…' : 'Save Payment Settings'}
        </Button>
      </div>
    </form>
  );
}
