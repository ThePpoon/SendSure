import { Footer, Nav } from '../ui';

/** 404.html: one file for every unknown URL, so it speaks both languages. */
export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="main" tabIndex={-1} className="page">
        <div className="wrap nf">
          <p className="nf-code">404</p>
          <h1>ไม่พบหน้านี้</h1>
          <p className="sub">
            หน้าที่คุณหาอาจถูกย้ายหรือไม่มีอยู่ <a href="/">กลับหน้าแรก</a>
          </p>
          <p className="sub" lang="en">
            This page doesn’t exist or has moved. <a href="/en/">Go to the home page</a>
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
