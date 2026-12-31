// การพิมพ์รายงาน: รอข้อมูลให้ครบ เตรียมกราฟ แล้วคืนหน้าจอหลังพิมพ์
(() => {
  let restoreTab = false;

  const detailOpen = () => !document.getElementById('detail-modal').classList.contains('hidden');
  const dataReady = () => !document.querySelector('#view-dashboard.is-loading') && bpmData !== null;

  // รอข้อมูลโครงการและงบประมาณ ถ้าเกินเวลาจะคืนค่า false
  const waitForData = (timeout = 10000) => new Promise((resolve) => {
    const started = Date.now();
    (function check() {
      if (dataReady()) resolve(true);
      else if (Date.now() - started > timeout) resolve(false);
      else setTimeout(check, 150);
    })();
  });

  const redrawCharts = () => [deptChart, phaseChart].forEach((chart) => {
    if (!chart) return;
    chart.stop();
    chart.resize();
    chart.update('none'); // วาดทันทีโดยไม่มีแอนิเมชัน กราฟจึงไม่ว่างในเอกสาร
  });

  // ทำงานทั้งตอนกดปุ่มและตอนกด Ctrl+P (ต้องทำงานแบบ synchronous)
  window.addEventListener('beforeprint', () => {
    if (detailOpen()) {
      document.body.classList.add('print-detail');
      return;
    }
    if (currentTab === 'bpm') {
      document.body.classList.add('print-bpm');
      return;
    }
    const view = document.getElementById('view-dashboard');
    if (!view.classList.contains('active')) {
      view.classList.add('active'); // กราฟต้องมองเห็นได้จึงจะวัดขนาดถูก
      restoreTab = true;
    }
    redrawCharts();
  });

  window.addEventListener('afterprint', () => {
    document.body.classList.remove('print-detail', 'print-bpm');
    if (restoreTab) {
      document.getElementById('view-dashboard').classList.remove('active');
      restoreTab = false;
    }
    redrawCharts();
  });

  window.printDashboard = async () => {
    if (!dataReady()) toast('กำลังเตรียมข้อมูลก่อนพิมพ์...', 'info');
    if (!(await waitForData())) toast('ข้อมูลบางส่วนยังโหลดไม่เสร็จ รายงานอาจไม่ครบ', 'error');
    if (document.fonts) await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('img[data-logo]')].map((img) => img.decode().catch(() => {})));
    window.print();
  };

  window.printDetail = () => window.print();
  window.printBpm = () => window.print(); // beforeprint เลือกหน้า BPM ให้เอง
})();