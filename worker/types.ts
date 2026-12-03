export type Env = {
  DB: D1Database;
  MUSIC: R2Bucket;
  /** Required to create the first (admin) account on the live site. Set with `wrangler secret put SETUP_SECRET`. */
  SETUP_SECRET?: string;
};

export type User = {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "user";
};

export type AppEnv = { Bindings: Env; Variables: { user: User } };
