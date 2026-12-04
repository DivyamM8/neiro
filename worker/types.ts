export type Env = {
  DB: D1Database;
  MUSIC: R2Bucket;
  /**
   * The admin account on the live site is created from these on first use
   * (set them as encrypted secrets in the Cloudflare dashboard, never in code).
   */
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD?: string;
};

export type User = {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "user";
};

export type AppEnv = { Bindings: Env; Variables: { user: User } };
