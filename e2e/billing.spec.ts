import { test, expect } from '@playwright/test'
import { db } from '../src/lib/db'
import { freshEmail, signIn } from './helpers'

/// Checks Free and Pro plan states rendered on /account without calling external Stripe Checkout.
test('a Free agent sees Free plan limits on /account, and an App Store Pro subscription unlocks Pro', async ({ page }) => {
  const email = freshEmail('billing')
  await signIn(page, email)

  await page.goto('/account')
  await expect(page.getByText('Free', { exact: true })).toBeVisible()
  await expect(page.getByTestId('plan-usage')).toHaveText('0 of 5 active properties')
  await expect(page.getByText('Pro is S$49 each month')).toBeVisible()
  await expect(page.getByRole('link', { name: 'hello@nottoosweetlabs.com' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upgrade to Pro' })).toHaveCount(0)

  const payer = await db.stakeholder.findUniqueOrThrow({ where: { email } })
  const future = new Date(Date.now() + 30 * 86400 * 1000)
  let accountId: string | undefined
  let purchaseId: string | undefined
  let subscriptionId: string | undefined

  try {
    const account = await db.appleBillingAccount.create({
      data: {
        workspaceKey: `stakeholder:${payer.id}`,
        stakeholderId: payer.id,
      },
    })
    accountId = account.id

    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const purchase = await db.applePurchase.create({
      data: {
        originalTransactionId: `e2e-orig-${stamp}`,
        transactionId: `e2e-tx-${stamp}`,
        accountId: account.id,
        productId: 'app.kivilo.pro.monthly',
        environment: 'Sandbox',
        state: 'ACTIVE',
        expiresAt: future,
        autoRenewing: true,
        grantedAt: new Date(),
      },
    })
    purchaseId = purchase.id

    const subscription = await db.subscription.create({
      data: {
        stakeholderId: payer.id,
        plan: 'PRO',
        seats: 1,
        status: 'APPLE_ACTIVE',
        applePurchaseId: purchase.id,
        currentPeriodEnd: future,
        managedById: payer.id,
      },
    })
    subscriptionId = subscription.id

    await page.reload()
    await expect(page.getByText('Pro', { exact: true })).toBeVisible()
    await expect(page.getByTestId('plan-usage')).toHaveText('0 active properties (unlimited on Pro)')
    await expect(page.getByText(', paid through the App Store')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Manage in the App Store' })).toHaveAttribute(
      'href',
      'https://apps.apple.com/account/subscriptions',
    )
    await expect(page.getByRole('button', { name: 'Upgrade to Pro' })).toHaveCount(0)
  } finally {
    if (subscriptionId) await db.subscription.deleteMany({ where: { id: subscriptionId } })
    if (purchaseId) await db.applePurchase.deleteMany({ where: { id: purchaseId } })
    if (accountId) await db.appleBillingAccount.deleteMany({ where: { id: accountId } })
  }
})
