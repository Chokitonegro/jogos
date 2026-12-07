/**
 * Minimalist Local 2-Player Chess UI with Automatic Turn-Based Board Rotation.
 */
(function () {
  'use strict';

  const { ChessEngine, FILES, RANKS, squareName } = window.ChessLib;
  const { PIECE_NAMES_PT, getPieceSVG } = window.ChessPieces;

  const engine = new ChessEngine();

  let selectedSquare = null;
  let legalMovesForSelected = [];
  let pendingPromotion = null;

  const boardEl = document.getElementById('board');
  const statusDotEl = document.getElementById('status-dot');
  const statusTextEl = document.getElementById('status-text');
  const promotionModalEl = document.getElementById('promotion-modal');
  const promotionOptionsEl = document.getElementById('promotion-options');

  const squareEls = Array.from({ length: 8 }, () => Array(8).fill(null));

  function initBoard() {
    const fragment = document.createDocumentFragment();

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sqBtn = document.createElement('button');
        sqBtn.type = 'button';
        sqBtn.dataset.row = String(row);
        sqBtn.dataset.col = String(col);
        sqBtn.setAttribute('role', 'gridcell');

        if (col === 0) {
          const rankLabel = document.createElement('span');
          rankLabel.className = 'coord-rank';
          rankLabel.textContent = RANKS[row];
          sqBtn.appendChild(rankLabel);
        }
        if (row === 7) {
          const fileLabel = document.createElement('span');
          fileLabel.className = 'coord-file';
          fileLabel.textContent = FILES[col];
          sqBtn.appendChild(fileLabel);
        }

        const pieceWrap = document.createElement('span');
        pieceWrap.className = 'piece-wrap';
        sqBtn.appendChild(pieceWrap);

        squareEls[row][col] = sqBtn;
        fragment.appendChild(sqBtn);
      }
    }

    boardEl.innerHTML = '';
    boardEl.appendChild(fragment);
  }

  function renderStatus() {
    if (engine.status === 'checkmate') {
      const winner = engine.winner === 'w' ? 'Brancas' : 'Pretas';
      statusDotEl.className = 'status-dot over';
      statusTextEl.textContent = `Xeque-mate! ${winner} vencem`;
      return;
    }

    if (engine.status === 'stalemate') {
      statusDotEl.className = 'status-dot over';
      statusTextEl.textContent = 'Empate por afogamento';
      return;
    }

    if (engine.status.startsWith('draw_')) {
      statusDotEl.className = 'status-dot over';
      statusTextEl.textContent = 'Empate';
      return;
    }

    const turnLabel = engine.turn === 'w' ? 'Vez das Brancas' : 'Vez das Pretas';
    const checkLabel = engine.isInCheck(engine.turn) ? ' (Xeque!)' : '';
    statusDotEl.className = `status-dot ${engine.turn}`;
    statusTextEl.textContent = turnLabel + checkLabel;
  }

  function renderBoard() {
    boardEl.classList.toggle('flipped', engine.turn === 'b');

    const inCheckColor = engine.status === 'playing' && engine.isInCheck(engine.turn) ? engine.turn : null;
    const checkedKing = inCheckColor ? engine.findKing(inCheckColor) : null;

    const legalTargetMap = new Map();
    for (const m of legalMovesForSelected) {
      const key = `${m.to.row},${m.to.col}`;
      if (!legalTargetMap.has(key)) {
        legalTargetMap.set(key, m);
      }
    }

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sqBtn = squareEls[row][col];
        const isLight = (row + col) % 2 === 0;
        const classes = ['square', isLight ? 'light' : 'dark'];

        const piece = engine.getPiece(row, col);
        const isSelected = selectedSquare && selectedSquare.row === row && selectedSquare.col === col;
        if (isSelected) classes.push('selected');

        if (checkedKing && checkedKing.row === row && checkedKing.col === col) {
          classes.push('in-check');
        }

        const legalTarget = legalTargetMap.get(`${row},${col}`);
        if (legalTarget) {
          const isCapture = Boolean(piece) || legalTarget.isEnPassant;
          classes.push(isCapture ? 'legal-capture' : 'legal-move');
        }

        sqBtn.className = classes.join(' ');

        const coord = squareName(row, col);
        if (piece) {
          const colorLabel = piece.color === 'w' ? 'branco' : 'preto';
          sqBtn.setAttribute('aria-label', `${coord}, ${PIECE_NAMES_PT[piece.type]} ${colorLabel}`);
        } else {
          sqBtn.setAttribute('aria-label', `${coord}, casa vazia`);
        }

        const pieceWrap = sqBtn.querySelector('.piece-wrap');
        const nextCode = piece ? piece.color + piece.type : '';
        if (pieceWrap.dataset.piece !== nextCode) {
          pieceWrap.dataset.piece = nextCode;
          pieceWrap.innerHTML = piece ? getPieceSVG(piece.color, piece.type) : '';
        }
      }
    }
  }

  function renderAll() {
    renderStatus();
    renderBoard();
  }

  function clearSelection() {
    selectedSquare = null;
    legalMovesForSelected = [];
  }

  function openPromotionModal(fromRow, fromCol, toRow, toCol, color) {
    pendingPromotion = { fromRow, fromCol, toRow, toCol, color };
    promotionOptionsEl.innerHTML = '';

    for (const type of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.dataset.piece = type;
      btn.innerHTML = `${getPieceSVG(color, type)}<span>${PIECE_NAMES_PT[type]}</span>`;
      btn.addEventListener('click', () => {
        if (!pendingPromotion) return;
        const { fromRow: fr, fromCol: fc, toRow: tr, toCol: tc } = pendingPromotion;
        closePromotionModal();
        executeMove(fr, fc, tr, tc, type);
      });
      promotionOptionsEl.appendChild(btn);
    }

    promotionModalEl.classList.remove('hidden');
  }

  function closePromotionModal() {
    pendingPromotion = null;
    promotionModalEl.classList.add('hidden');
  }

  function executeMove(fromRow, fromCol, toRow, toCol, promotionChoice = null) {
    const result = engine.makeMove(fromRow, fromCol, toRow, toCol, promotionChoice);
    if (!result.ok) {
      if (result.reason === 'needs_promotion') {
        openPromotionModal(fromRow, fromCol, toRow, toCol, engine.turn);
      }
      return;
    }

    clearSelection();
    renderAll();
  }

  function handleSquareClick(row, col) {
    if (engine.status !== 'playing' || pendingPromotion) return;

    const clickedPiece = engine.getPiece(row, col);

    if (selectedSquare) {
      if (selectedSquare.row === row && selectedSquare.col === col) {
        clearSelection();
        renderBoard();
        return;
      }

      const isLegalDest = legalMovesForSelected.some((m) => m.to.row === row && m.to.col === col);
      if (isLegalDest) {
        executeMove(selectedSquare.row, selectedSquare.col, row, col, null);
        return;
      }

      if (clickedPiece && clickedPiece.color === engine.turn) {
        selectedSquare = { row, col };
        legalMovesForSelected = engine.getLegalMovesForSquare(row, col);
        renderBoard();
        return;
      }

      clearSelection();
      renderBoard();
      return;
    }

    if (clickedPiece && clickedPiece.color === engine.turn) {
      selectedSquare = { row, col };
      legalMovesForSelected = engine.getLegalMovesForSquare(row, col);
      renderBoard();
    }
  }

  boardEl.addEventListener('click', (event) => {
    const sqBtn = event.target.closest('.square');
    if (!sqBtn) return;
    const row = parseInt(sqBtn.dataset.row, 10);
    const col = parseInt(sqBtn.dataset.col, 10);
    if (!Number.isNaN(row) && !Number.isNaN(col)) {
      handleSquareClick(row, col);
    }
  });

  promotionModalEl.addEventListener('click', (event) => {
    if (event.target === promotionModalEl) {
      closePromotionModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (pendingPromotion) {
        closePromotionModal();
      } else if (selectedSquare) {
        clearSelection();
        renderBoard();
      }
    }
  });

  initBoard();
  renderAll();
})();
