const path = require("path");
const { initOpenNextCloudflareForDev } = require("@opennextjs/cloudflare");

initOpenNextCloudflareForDev();

module.exports = {
  sassOptions: {
    includePaths: [path.join(__dirname, "src/styles")],
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "discord.com",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "i.scdn.co",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "cdn3.emoji.gg",
        port: "",
        pathname: "/emojis/**",
      },
      {
        protocol: "https",
        hostname: "cdn.rcd.gg",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "media.discordapp.net",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "dscdn.dstn.to",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "dcdn.dstn.to",
        port: "",
        pathname: "/**",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/instagram",
        destination: "https://instagram.com/abyb.1",
        permanent: true,
      },
      {
        source: "/roblox",
        destination: "https://www.roblox.com/users/1942444477/profile",
        permanent: true,
      },
      {
        source: "/tiktok",
        destination: "https://www.tiktok.com/@abyb.1",
        permanent: true,
      },
      {
        source: "/github",
        destination: "https://github.com/abyn365",
        permanent: true,
      },
      {
        source: "/spotify",
        destination: "https://spotify.link/XuGGbL7o8Zb",
        permanent: true,
      },
      {
        source: "/discord",
        destination: "http://discord.com/users/abynb",
        permanent: true,
      },
      {
        source: "/pinterest",
        destination: "https://pinterest.com/abyn6/",
        permanent: true,
      },
    ];
  },
  trailingSlash: false,
};
