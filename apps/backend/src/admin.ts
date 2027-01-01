import "dotenv/config";
import mongoose from "mongoose";
import { UserSchema } from "./common/schemas";

async function main() {
  const [action, address] = process.argv.slice(2);
  const email = address?.trim().toLowerCase();
  if (!email || !["grant", "revoke"].includes(action))
    throw new Error("Usage: npm run admin -- <grant|revoke> <account email>");
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Set MONGODB_URI in apps/backend/.env");
  await mongoose.connect(uri);
  try {
    const isAdmin = action === "grant";
    const result = await mongoose.model("User", UserSchema).updateOne(
      { email },
      { $set: { isAdmin }, $unset: { adminGrantedBy: 1 } },
    );
    if (!result.matchedCount) throw new Error("Account not found");
    console.log(`Admin access ${isAdmin ? "enabled" : "disabled"} for ${email}`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
