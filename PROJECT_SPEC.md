# MsingiPoaOS — Project Specification (LOCKED)

Multi-Tenant SaaS School Management System for Kenya's Competency-Based Education (CBE) curriculum.
Covers Pre-Primary (PP1–PP2), Primary (Grades 1–6) and Junior School (Grades 7–9).

> These architectural rules are locked. Any deviation requires an explicit, documented amendment to this file.

---

## 1. Repository Structure (Single Root Monorepo)

```
msingipoaos/
├── package.json        # root: concurrently runs client + server
├── PROJECT_SPEC.md
├── .gitignore
├── client/             # Next.js frontend
└── server/             # Express API
```

### 1.1 `/client`
| Concern | Choice |
|---|---|
| Framework | Next.js (App Router, TypeScript) |
| Styling | Tailwind CSS |
| Components | `shadcn/ui` |
| Icons | Lucide Icons |
| State | Zustand (auth + UI state) |
| HTTP | Axios or Fetch wrapper (single shared API client; attaches auth, handles refresh) |

### 1.2 `/server`
| Concern | Choice |
|---|---|
| Runtime / Framework | Node.js, Express.js (TypeScript) |
| Database | MongoDB with Mongoose |
| Validation | Zod (all request bodies, params and queries) |
| Auth | JWT — Access + Refresh tokens, delivered via HTTP-only cookies or Bearer headers |
| Password hashing | bcryptjs |
| Payments | Paystack API (fee collection) |
| Media | Cloudinary (media / student passports) |

### 1.3 Root `package.json`
- Uses `concurrently` so that `npm run dev` starts both `/client` and `/server` simultaneously.

---

## 2. Multi-Tenancy Rules (STRICT)

1. Every tenant-scoped MongoDB collection MUST include a **required, indexed** `schoolId: ObjectId` field referencing the `School` collection:
   - `users`, `students`, `academicyears`, `grades`, `streams`, `learningareas`, `assessments`, `feestructures`, `invoices`, `transactions`, `attendance`
2. Only `SUPER_ADMIN` users operate across tenants (`schoolId: null`). `schoolId` is therefore nullable **only** on `SUPER_ADMIN` user documents.
3. Every authenticated tenant API request MUST extract `schoolId` from the **verified JWT**. A `schoolId` supplied in the request body, params or query by a regular user MUST be ignored/rejected — never trusted.
4. All tenant queries MUST be filtered by the JWT-derived `schoolId`; cross-tenant reads/writes are forbidden outside `SUPER_ADMIN` routes.

---

## 3. CBE Curriculum Levels

| Level | Grades | Model |
|---|---|---|
| `PRE_PRIMARY` | PP1, PP2 | Class-teacher based |
| `LOWER_PRIMARY` | Grade 1, Grade 2, Grade 3 | Class-teacher based |
| `UPPER_PRIMARY` | Grade 4, Grade 5, Grade 6 | Class-teacher based, KPSEA readiness |
| `JUNIOR_SCHOOL` | Grade 7, Grade 8, Grade 9 | Subject-teacher based, SBA, CSL, KJSEA readiness |

---

## 4. CBE Assessment Scale

4-point rubric:

| Code | Meaning | Points |
|---|---|---|
| `EE` | Exceeding Expectations | 4 |
| `ME` | Meeting Expectations | 3 |
| `AE` | Approaching Expectations | 2 |
| `BE` | Below Expectations | 1 |

**Hierarchy:** Grade → Learning Area → Strand → Sub-strand → Rubric Score + Teacher Remarks.

---

## 5. User Roles (RBAC)

| Role | Description |
|---|---|
| `SUPER_ADMIN` | Platform owner — onboards schools, manages subscriptions |
| `SCHOOL_ADMIN` | Director / Head of Institution |
| `DEPUTY_HEAD` | Deputy Head (Primary or Junior School) |
| `BURSAR` | Finance, fee structures, Paystack reconciliation, receipts |
| `CLASS_TEACHER` | Daily attendance, Primary learning areas, report card comments |
| `SUBJECT_TEACHER` | Junior School specialized learning areas, SBA & practicals |
| `PARENT` | Read-only view of linked children's attendance, CBE reports, fee statements; Paystack fee payment |

---

## 6. Design System

- **Aesthetic:** Clean, modern SaaS dashboard. Crisp white/slate surfaces.
- **Sidebar:** Deep Navy `#0F172A`.
- **Primary accent:** Emerald `#10B981` — actions and positive metrics.
- **Alerts / arrears:** Amber and Red.
- **Responsiveness:** Mobile-responsive; must work well for teachers on phones or low-end school laptops (lightweight pages, touch-friendly targets).

| Token | Value |
|---|---|
| Sidebar | `#0F172A` |
| Primary | `#10B981` |
| Warning | Amber |
| Danger / Arrears | Red |
| Surfaces | White / Slate |
