import type { AppProps } from "next/app";
import { useEffect } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { ThemeProvider } from "../components/ThemeProvider";
import Navbar from "../components/Navbar";
import InteractiveBackground from "../components/InteractiveBackground";

import "../styles/globals.css";
import "@fontsource/jost/400.css";
import "@fontsource/jost/500.css";
import "@fontsource/jost/600.css";
import "@fontsource/jost/700.css";
import "@fontsource/sen/400.css";
import "@fontsource/sen/700.css";

function MyApp({ Component, pageProps }: AppProps) {
  const router = useRouter();

  useEffect(() => {
    if (!router.isReady) return;
    const path = router.asPath.split(/[?#]/, 1)[0];
    fetch("/api/security/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
      keepalive: true,
    }).catch((error) => console.error("Failed to record site visit:", error));
  }, [router.asPath, router.isReady]);

  return (
    <ThemeProvider>
      <Head>
        <title>Abyan | diri.pp.ua</title>
        <meta
          name="description"
          content="Abyan is a student developer from Indonesia building small things for the web."
        />
        <meta name="author" content="Abyan" />
        <meta property="og:title" content="Abyan, student developer" />
        <meta
          property="og:description"
          content="Building things from Indonesia."
        />
        <meta property="og:image" content="https://diri.pp.ua/api/og" />
        <meta property="og:url" content="https://diri.pp.ua" />
        <meta property="og:type" content="website" />
        <meta name="theme-color" content="#101213" />
      </Head>

      <div
        className={`site-shell relative isolate min-h-screen ${
          router.pathname === "/" ? "site-shell--home" : ""
        }`}
      >
        <InteractiveBackground />
        <div className="relative z-10">
          <a className="skip-link" href="#site-content">
            Skip to main content
          </a>
          <Navbar />
          <div id="site-content" tabIndex={-1}>
            <Component {...pageProps} />
          </div>
        </div>
      </div>
    </ThemeProvider>
  );
}

export default MyApp;
