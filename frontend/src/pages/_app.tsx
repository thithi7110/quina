import type { AppProps } from "next/app";
import Link from "next/link";
import { createGlobalStyle } from "styled-components";
import styled from "styled-components";

const GlobalStyle = createGlobalStyle`
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif;
    background: #f5f6f8;
    color: #1a1a1a;
  }
  a { color: inherit; text-decoration: none; }
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 14px 24px;
  background: #1f2937;
  color: #fff;
`;

const Brand = styled.span`
  font-weight: 700;
  font-size: 18px;
  letter-spacing: 0.04em;
`;

const Nav = styled.nav`
  display: flex;
  gap: 16px;
  font-size: 14px;
  a:hover { opacity: 0.8; }
`;

const Main = styled.main`
  max-width: 1100px;
  margin: 0 auto;
  padding: 24px;
`;

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <GlobalStyle />
      <Header>
        <Brand>quina</Brand>
        <Nav>
          <Link href="/">物件をさがす</Link>
          <Link href="/admin">管理画面</Link>
        </Nav>
      </Header>
      <Main>
        <Component {...pageProps} />
      </Main>
    </>
  );
}
