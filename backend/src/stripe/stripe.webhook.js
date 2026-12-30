import Stripe from 'stripe';
import { findUserById } from '../auth/auth.service.js';
import { AppError } from '../errors/AppError.js';
import { logError } from '../errors/logError.js';
import {
  findUserByStripeCustomerId,
  updateUserPaidStatus,
  unlockAllSessionsForUser,
} from './stripe.service.js';

let defaultStripe;

const getDefaultStripe = () => {
  defaultStripe ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return defaultStripe;
};

export function createHandleWebhook({
  stripe,
  findUserById: lookupById = findUserById,
  findUserByStripeCustomerId: lookupByCustomer = findUserByStripeCustomerId,
  updateUserPaidStatus: grantPaid = updateUserPaidStatus,
  unlockAllSessionsForUser: unlockSessions = unlockAllSessionsForUser,
} = {}) {
  return async function handleWebhook(req, res) {
    const sig = req.headers['stripe-signature'];
    const client = stripe ?? getDefaultStripe();

    let event;
    try {
      event = client.webhooks.constructEvent(
        req.body,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET,
      );
    } catch (err) {
      throw new AppError(400, 'webhookSignatureInvalid', { cause: err });
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;

      let user = null;
      if (session.metadata?.user_id) {
        user = await lookupById(session.metadata.user_id);
      }
      if (!user && session.customer) {
        user = await lookupByCustomer(session.customer);
      }

      if (!user) {
        // A 4xx is not logged by default, but here someone paid and got nothing.
        logError(req, 'webhook_user_not_found');
        throw new AppError(400, 'webhookUserNotFound');
      }

      await grantPaid(user.id, session.payment_intent);
      await unlockSessions(user.id);
    }

    return res.json({ received: true });
  };
}

export const handleWebhook = createHandleWebhook();
