# LIFE EXP — budgeting and health benchmark study

Direction: native-feeling, mobile-first, original and genuinely useful offline. This is a relevance-ranked design shortlist, not an objective market or ratings ranking. The examples are inspiration for local features, not source code, copied screens, or integrations.

## Budgeting and accounts

1. [Wallet by BudgetBakers](https://budgetbakers.com/en/products/wallet/) — integrated manual accounts and dashboard, planned bills and projected balances. [Account settings](https://support.budgetbakers.com/hc/en-us/articles/36544201479186-Archiving-an-account-vs-Exclude-from-statistics-what-s-the-difference) distinguish archiving and statistics inclusion, and [planned payments](https://budgetbakers.com/en/products/wallet/features/planned-payments/) distinguish forecast from actual records.
2. [Money Manager by Realbyte](https://www.realbyteapps.com/) — clear account organization, balances, grouped assets and liabilities, and transaction management. Its [account management guide](https://help.realbyteapps.com/hc/en-us/articles/360042844574-How-to-register-edit-delete-rearrange-an-account) and [group updates](https://help.realbyteapps.com/hc/en-us/articles/48855415561753-Android-4-10-x-Update-July-2025) are useful precedents.
3. [Actual Budget](https://actualbudget.org/) — open-source, local-first architecture, transparent ledger and [reconciliation](https://actualbudget.org/docs/accounts/reconciliation/). No account linking or server should be required for our manual workflow.
4. [Monefy](https://www.monefy.com/) — simple amount entry, account selection, quick balance and expense visualization; [help center](https://www.monefy.com/help-center).
5. [YNAB](https://www.ynab.com/features) — category/goal planning and debt payoff workflow; subscription model is not a dependency for LIFE EXP.

**Original design decisions:** grouped account types, active net balance and positive/negative balances, an account-specific summary with month income and expense, balance privacy, archived accounts that retain history, and an explicit account-filtered transaction history. The broad transaction reports are kept separate from active-account totals. Transfers and statement reconciliation are future improvements; they require dedicated accounting logic rather than treating transfers as income or expenses.

## Health, workouts and meal planning

1. [FitOn](https://fitonapp.com/) — workout categories, difficulty, equipment and programs; [premium options](https://fitonapp.com/pro/) include meal-planning features. Useful patterns for user-created workout sessions, not an exercise video subscription dependency.
2. [HealthifyMe](https://www.healthifyme.com/my/) — integrated daily health, meals, workouts and progress. AI coaching and wearable integration are not offline dependencies.
3. [Samsung Health](https://www.samsung.com/my/apps/samsung-health/) — modular overview cards and health progress.
4. [Lifesum](https://help.lifesum.com/en/article/traditional-food-tracking-4nzcd7/) — diary-first food entry, repeatable meals and [meal programs](https://help.lifesum.com/en/article/list-of-all-programs-meal-plans-2f4krr/).
5. [MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/39985611667341-Your-Today-tab) — daily calorie dashboard, diary and [planned-to-logged meal flow](https://support.myfitnesspal.com/hc/en-us/articles/34603055097869-How-to-use-the-Meal-Planner); advanced meal planning is a paid feature there.

**Original design decisions:** overview, nutrition and workout views; shared week/date navigation; existing profile measurements and BMI retained; planned meals separated from actually logged calories; workout plans with user-defined type, level, equipment, exercises/notes and completion. No prescribed diets, automatic calorie burn estimates, paid food databases, remote exercise libraries or health subscriptions. Future milestones include recipes/favorites, structured exercise sets/reps, manual water tracking and optional local EVA insights.

## Visual identity

Use a restrained forest-green action palette, bright green accents in dark mode, clean light surfaces, readable system fonts, consistent modular cards, minimal navigation and accessible labels. Retain the LIFE EXP and EVA identity, existing icon, standard Save and close controls, user data, manual backups and matching Android/PWA releases.

Research was based on the linked first-party public product and help pages reviewed around January 1, 2027 MYT.
