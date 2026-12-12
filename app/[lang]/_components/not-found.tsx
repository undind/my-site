import { lang as getLang } from "next/root-params";

import { Container } from "@radix-ui/themes";

import { getDictionary } from "@/app/[lang]/dictionaries";
import { defaultLocale, hasLocale } from "@/app/[lang]/locales";

export default async function LocalizedNotFound() {
  const lang = await getLang();
  const locale = lang && hasLocale(lang) ? lang : defaultLocale;
  const dict = await getDictionary(locale);

  return (
    <Container size="4" px="4" className="align-center flex min-h-75 justify-center overflow-hidden">
      <section className="h-full text-center">
        <h1 className="text-4xl font-bold md:text-6xl">{dict.notfound.title}</h1>
      </section>
    </Container>
  );
}
