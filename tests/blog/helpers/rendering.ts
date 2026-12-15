import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export function render(element: ReactElement): string {
  return renderToStaticMarkup(element);
}

export const element = createElement;
