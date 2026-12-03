"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let alive = true;
    let redirected = false;

    (async () => {
      try {
        const res = await fetch("/api/auth/session", {
          credentials: "include",
        });
        if (!alive) return;

        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            user?: { role?: string };
          };
          const userRole = data.user?.role;
          redirected = true;
          if (userRole === "eleve") {
            router.push("/eleve");
          } else if (userRole === "admin") {
            router.push("/admin");
          } else {
            router.push("/enseignant");
          }
        }
      } catch {
        // ignore
      } finally {
        if (alive && !redirected) {
          setChecking(false);
          router.push("/login");
        } else if (alive) {
          setChecking(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [router]);

  if (checking) {
    return (
      <main className="min-h-screen flex items-center justify-center p-8">
        <Card className="max-w-md w-full" hover>
          <CardHeader>
            <CardTitle>HMS-GC</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-foreground-tertiary">
              Vérification de votre session...
            </p>
            <Button className="w-full" variant="outline" disabled>
              Veuillez patienter
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return null;
}
