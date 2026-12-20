import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatAmount2,
  normalizeCustomerPhone,
  PAYMENT_REF_RE,
  PENDING_UPI_MESSAGE,
  UPI_ID_RE,
  validateCustomerName,
} from '../src/utils/customer.js'

test('Client checkout helpers validate names, normalize Indian & international E.164 phones, and keep pending message unpaid', () => {
  assert.equal(validateCustomerName('A'), null)
  assert.equal(validateCustomerName('  Priya Sharma  '), 'Priya Sharma')
  assert.equal(validateCustomerName('A'.repeat(61)), null)

  assert.equal(normalizeCustomerPhone('9876543210'), '+919876543210')
  assert.equal(normalizeCustomerPhone('0 98765-43210'), '+919876543210')
  assert.equal(normalizeCustomerPhone('+1 (415) 555-2671'), '+14155552671')
  assert.equal(normalizeCustomerPhone('1234567890'), null)
  assert.equal(normalizeCustomerPhone('12345'), null)

  assert.equal(UPI_ID_RE.test('cafe@okicici'), true)
  assert.equal(UPI_ID_RE.test('bad-upi'), false)
  assert.equal(PAYMENT_REF_RE.test('UTR987654'), true)
  assert.equal(PAYMENT_REF_RE.test('ab'), false)
  assert.equal(formatAmount2(240), '240.00')

  assert.equal(PENDING_UPI_MESSAGE, 'Waiting for the restaurant to confirm your payment')
  assert.ok(!/\bpaid\b/i.test(PENDING_UPI_MESSAGE))
})
