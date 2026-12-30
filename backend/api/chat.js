/**
 * Vercel Serverless API Route: /api/chat
 *
 * Handles chat requests in a stateless manner for the backend Vercel deployment.
 * State is passed in the request body and returned in the response.
 *
 * CORS: Set FRONTEND_ORIGIN in Vercel (e.g. https://detox-mental-2-0.vercel.app)
 * so the browser allows requests from the frontend. OPTIONS (preflight) is handled
 * so the browser's automatic preflight request is accepted.
 */

import dotenv from "dotenv";
import { chatController, buildAllowLlmCall } from "../src/onboarding/onboarding.controller.js";
import { AppError } from "../src/errors/AppError.js";
import { errorHandler } from "../src/errors/errorHandler.js";

dotenv.config();

const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "";

function setCorsHeaders(res) {
  if (FRONTEND_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", FRONTEND_ORIGIN);
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
}

export default async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  try {
    if (req.method !== "POST") {
      throw new AppError(405, "methodNotAllowed");
    }

    const { message, sessionState, chipId } = req.body;

    if (message != null && typeof message !== "string") {
      throw new AppError(400, "chatMessageInvalid");
    }

    if (chipId != null && typeof chipId !== "string") {
      throw new AppError(400, "chatChipIdInvalid");
    }

    const result = await chatController({
      message,
      sessionState,
      chipId,
      client: req.llmClient,
      allowLlmCall: buildAllowLlmCall(req),
    });

    return res.status(200).json({
      reply: result.reply,
      state: result.state,
      data: result.data,
      ...(result.ctaPrompt != null && { ctaPrompt: result.ctaPrompt }),
      ...(result.replyFull != null && { replyFull: result.replyFull }),
      ...(result.faqChips != null && { faqChips: result.faqChips }),
      ...(result.challengeChip != null && { challengeChip: result.challengeChip }),
      ...(result.challengePromptLabel != null && {
        challengePromptLabel: result.challengePromptLabel,
      }),
    });
  } catch (err) {
    return errorHandler(err, req, res);
  }
}
