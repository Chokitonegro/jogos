/**
 * Official FIDE-compliant Chess Rules Engine (Local 2-Player).
 * Pure JavaScript, zero dependencies. Works in Browser globals and Node.js.
 */
(function (root) {
  'use strict';

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  const INITIAL_LAYOUT = [
    ['br', 'bn', 'bb', 'bq', 'bk', 'bb', 'bn', 'br'],
    ['bp', 'bp', 'bp', 'bp', 'bp', 'bp', 'bp', 'bp'],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    ['wp', 'wp', 'wp', 'wp', 'wp', 'wp', 'wp', 'wp'],
    ['wr', 'wn', 'wb', 'wq', 'wk', 'wb', 'wn', 'wr']
  ];

  function inBounds(r, c) {
    return r >= 0 && r < 8 && c >= 0 && c < 8;
  }

  function opponentOf(color) {
    return color === 'w' ? 'b' : 'w';
  }

  function squareName(r, c) {
    return FILES[c] + RANKS[r];
  }

  function parseSquare(name) {
    if (typeof name !== 'string' || name.length !== 2) return null;
    const c = FILES.indexOf(name[0]);
    const r = RANKS.indexOf(name[1]);
    if (c === -1 || r === -1) return null;
    return { row: r, col: c };
  }

  function cloneBoard(board) {
    return board.map((row) => row.map((cell) => (cell ? { color: cell.color, type: cell.type } : null)));
  }

  class ChessEngine {
    constructor(fen) {
      this.reset();
      if (fen) {
        this.loadFEN(fen);
      }
    }

    reset() {
      this.board = INITIAL_LAYOUT.map((row) =>
        row.map((code) => (code ? { color: code[0], type: code[1] } : null))
      );
      this.turn = 'w';
      this.castling = { wK: true, wQ: true, bK: true, bQ: true };
      this.enPassant = null;
      this.halfmoveClock = 0;
      this.fullmoveNumber = 1;
      this.capturedBy = { w: [], b: [] };
      this.moveList = [];
      this.history = [];
      this.positionCounts = new Map();
      this.status = 'playing';
      this.winner = null;

      const key = this._getPositionKey();
      this.positionCounts.set(key, 1);
    }

    loadFEN(fen) {
      const parts = fen.trim().split(/\s+/);
      if (parts.length < 4) throw new Error('Invalid FEN');
      const [placement, turn, castlingStr, epStr, halfStr, fullStr] = parts;

      const rows = placement.split('/');
      if (rows.length !== 8) throw new Error('Invalid FEN board');

      const board = Array.from({ length: 8 }, () => Array(8).fill(null));
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') {
            c += parseInt(ch, 10);
          } else {
            const color = ch === ch.toUpperCase() ? 'w' : 'b';
            const type = ch.toLowerCase();
            if (!'pnbrqk'.includes(type) || c >= 8) throw new Error('Invalid FEN piece');
            board[r][c] = { color, type };
            c++;
          }
        }
        if (c !== 8) throw new Error('Invalid FEN row length');
      }

      this.board = board;
      this.turn = turn === 'b' ? 'b' : 'w';
      this.castling = {
        wK: castlingStr.includes('K'),
        wQ: castlingStr.includes('Q'),
        bK: castlingStr.includes('k'),
        bQ: castlingStr.includes('q')
      };
      this.enPassant = epStr && epStr !== '-' ? parseSquare(epStr) : null;
      this.halfmoveClock = halfStr ? parseInt(halfStr, 10) || 0 : 0;
      this.fullmoveNumber = fullStr ? parseInt(fullStr, 10) || 1 : 1;
      this.capturedBy = { w: [], b: [] };
      this.moveList = [];
      this.history = [];
      this.positionCounts = new Map();
      this.status = 'playing';
      this.winner = null;

      const key = this._getPositionKey();
      this.positionCounts.set(key, 1);
      this._updateGameStatus();
    }

    getPiece(row, col) {
      if (!inBounds(row, col)) return null;
      return this.board[row][col];
    }

    findKing(color) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === color && p.type === 'k') {
            return { row: r, col: c };
          }
        }
      }
      return null;
    }

    isSquareAttacked(targetRow, targetCol, byColor) {
      // Pawns
      const pawnDir = byColor === 'w' ? 1 : -1; // Pawns of byColor attack from row + pawnDir
      const pawnRow = targetRow + pawnDir;
      if (inBounds(pawnRow, targetCol - 1)) {
        const p = this.board[pawnRow][targetCol - 1];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
      if (inBounds(pawnRow, targetCol + 1)) {
        const p = this.board[pawnRow][targetCol + 1];
        if (p && p.color === byColor && p.type === 'p') return true;
      }

      // Knights
      const knightOffsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1]
      ];
      for (const [dr, dc] of knightOffsets) {
        const nr = targetRow + dr;
        const nc = targetCol + dc;
        if (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p && p.color === byColor && p.type === 'n') return true;
        }
      }

      // King
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = targetRow + dr;
          const nc = targetCol + dc;
          if (inBounds(nr, nc)) {
            const p = this.board[nr][nc];
            if (p && p.color === byColor && p.type === 'k') return true;
          }
        }
      }

      // Orthogonal rays (Rook / Queen)
      const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of orthoDirs) {
        let nr = targetRow + dr;
        let nc = targetCol + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }

      // Diagonal rays (Bishop / Queen)
      const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (const [dr, dc] of diagDirs) {
        let nr = targetRow + dr;
        let nc = targetCol + dc;
        while (inBounds(nr, nc)) {
          const p = this.board[nr][nc];
          if (p) {
            if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }

      return false;
    }

    isInCheck(color) {
      const king = this.findKing(color);
      if (!king) return false;
      return this.isSquareAttacked(king.row, king.col, opponentOf(color));
    }

    _generatePseudoMovesForPiece(row, col) {
      const piece = this.board[row][col];
      if (!piece) return [];
      const moves = [];
      const color = piece.color;
      const enemy = opponentOf(color);

      if (piece.type === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? 6 : 1;
        const promoRow = color === 'w' ? 0 : 7;

        const oneStep = row + dir;
        if (inBounds(oneStep, col) && !this.board[oneStep][col]) {
          if (oneStep === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) {
              moves.push({ from: { row, col }, to: { row: oneStep, col }, promotion: promo });
            }
          } else {
            moves.push({ from: { row, col }, to: { row: oneStep, col } });
            const twoStep = row + dir * 2;
            if (row === startRow && !this.board[twoStep][col]) {
              moves.push({ from: { row, col }, to: { row: twoStep, col }, isDoublePawnPush: true });
            }
          }
        }

        // Captures + En Passant
        for (const dc of [-1, 1]) {
          const nr = row + dir;
          const nc = col + dc;
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (target && target.color === enemy) {
            if (nr === promoRow) {
              for (const promo of ['q', 'r', 'b', 'n']) {
                moves.push({ from: { row, col }, to: { row: nr, col: nc }, promotion: promo, isCapture: true });
              }
            } else {
              moves.push({ from: { row, col }, to: { row: nr, col: nc }, isCapture: true });
            }
          } else if (this.enPassant && this.enPassant.row === nr && this.enPassant.col === nc) {
            const epPawn = this.board[row][nc];
            if (epPawn && epPawn.color === enemy && epPawn.type === 'p') {
              moves.push({
                from: { row, col },
                to: { row: nr, col: nc },
                isEnPassant: true,
                isCapture: true
              });
            }
          }
        }
      } else if (piece.type === 'n') {
        const offsets = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1]
        ];
        for (const [dr, dc] of offsets) {
          const nr = row + dr;
          const nc = col + dc;
          if (!inBounds(nr, nc)) continue;
          const target = this.board[nr][nc];
          if (!target || target.color === enemy) {
            moves.push({ from: { row, col }, to: { row: nr, col: nc }, isCapture: Boolean(target) });
          }
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs = [];
        if (piece.type === 'b' || piece.type === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (piece.type === 'r' || piece.type === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          let nr = row + dr;
          let nc = col + dc;
          while (inBounds(nr, nc)) {
            const target = this.board[nr][nc];
            if (!target) {
              moves.push({ from: { row, col }, to: { row: nr, col: nc } });
            } else {
              if (target.color === enemy) {
                moves.push({ from: { row, col }, to: { row: nr, col: nc }, isCapture: true });
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = row + dr;
            const nc = col + dc;
            if (!inBounds(nr, nc)) continue;
            const target = this.board[nr][nc];
            if (!target || target.color === enemy) {
              moves.push({ from: { row, col }, to: { row: nr, col: nc }, isCapture: Boolean(target) });
            }
          }
        }

        // Castling
        const homeRow = color === 'w' ? 7 : 0;
        if (row === homeRow && col === 4) {
          const canKingside = color === 'w' ? this.castling.wK : this.castling.bK;
          const canQueenside = color === 'w' ? this.castling.wQ : this.castling.bQ;

          if (canKingside) {
            const rook = this.board[homeRow][7];
            if (
              rook && rook.color === color && rook.type === 'r' &&
              !this.board[homeRow][5] && !this.board[homeRow][6] &&
              !this.isSquareAttacked(homeRow, 4, enemy) &&
              !this.isSquareAttacked(homeRow, 5, enemy) &&
              !this.isSquareAttacked(homeRow, 6, enemy)
            ) {
              moves.push({ from: { row, col }, to: { row: homeRow, col: 6 }, castling: 'K' });
            }
          }

          if (canQueenside) {
            const rook = this.board[homeRow][0];
            if (
              rook && rook.color === color && rook.type === 'r' &&
              !this.board[homeRow][1] && !this.board[homeRow][2] && !this.board[homeRow][3] &&
              !this.isSquareAttacked(homeRow, 4, enemy) &&
              !this.isSquareAttacked(homeRow, 3, enemy) &&
              !this.isSquareAttacked(homeRow, 2, enemy)
            ) {
              moves.push({ from: { row, col }, to: { row: homeRow, col: 2 }, castling: 'Q' });
            }
          }
        }
      }

      return moves;
    }

    _isMoveLegal(move) {
      const piece = this.board[move.from.row][move.from.col];
      if (!piece) return false;
      const color = piece.color;

      // Temporarily mutate board directly for speed and restore afterward
      const savedFrom = this.board[move.from.row][move.from.col];
      const savedTo = this.board[move.to.row][move.to.col];
      let savedEp = null;
      let savedRookFrom = null;
      let savedRookTo = null;

      this.board[move.from.row][move.from.col] = null;
      this.board[move.to.row][move.to.col] = move.promotion
        ? { color, type: move.promotion }
        : savedFrom;

      if (move.isEnPassant) {
        savedEp = this.board[move.from.row][move.to.col];
        this.board[move.from.row][move.to.col] = null;
      }

      if (move.castling) {
        const homeRow = move.from.row;
        const rookFromCol = move.castling === 'K' ? 7 : 0;
        const rookToCol = move.castling === 'K' ? 5 : 3;
        savedRookFrom = this.board[homeRow][rookFromCol];
        savedRookTo = this.board[homeRow][rookToCol];
        this.board[homeRow][rookFromCol] = null;
        this.board[homeRow][rookToCol] = savedRookFrom;
      }

      const inCheck = this.isInCheck(color);

      // Restore board
      this.board[move.from.row][move.from.col] = savedFrom;
      this.board[move.to.row][move.to.col] = savedTo;
      if (move.isEnPassant) {
        this.board[move.from.row][move.to.col] = savedEp;
      }
      if (move.castling) {
        const homeRow = move.from.row;
        const rookFromCol = move.castling === 'K' ? 7 : 0;
        const rookToCol = move.castling === 'K' ? 5 : 3;
        this.board[homeRow][rookFromCol] = savedRookFrom;
        this.board[homeRow][rookToCol] = savedRookTo;
      }

      return !inCheck;
    }

    getLegalMovesForSquare(row, col) {
      if (this.status !== 'playing') return [];
      const piece = this.getPiece(row, col);
      if (!piece || piece.color !== this.turn) return [];
      const pseudo = this._generatePseudoMovesForPiece(row, col);
      return pseudo.filter((m) => this._isMoveLegal(m));
    }

    getAllLegalMoves(color = this.turn) {
      const all = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.color === color) {
            const pseudo = this._generatePseudoMovesForPiece(r, c);
            for (const m of pseudo) {
              if (this._isMoveLegal(m)) all.push(m);
            }
          }
        }
      }
      return all;
    }

    _hasLegalEnPassant() {
      if (!this.enPassant) return false;
      const enemy = opponentOf(this.turn);
      const pawnRow = this.turn === 'w' ? this.enPassant.row + 1 : this.enPassant.row - 1;
      for (const dc of [-1, 1]) {
        const col = this.enPassant.col + dc;
        if (!inBounds(pawnRow, col)) continue;
        const p = this.board[pawnRow][col];
        if (p && p.color === this.turn && p.type === 'p') {
          const epTargetPawn = this.board[pawnRow][this.enPassant.col];
          if (epTargetPawn && epTargetPawn.color === enemy && epTargetPawn.type === 'p') {
            const move = {
              from: { row: pawnRow, col },
              to: { row: this.enPassant.row, col: this.enPassant.col },
              isEnPassant: true,
              isCapture: true
            };
            if (this._isMoveLegal(move)) return true;
          }
        }
      }
      return false;
    }

    _getPositionKey() {
      let rows = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) {
            empty++;
          } else {
            if (empty > 0) {
              rows += empty;
              empty = 0;
            }
            rows += p.color === 'w' ? p.type.toUpperCase() : p.type;
          }
        }
        if (empty > 0) rows += empty;
        if (r < 7) rows += '/';
      }

      const castlingStr =
        (this.castling.wK ? 'K' : '') +
        (this.castling.wQ ? 'Q' : '') +
        (this.castling.bK ? 'k' : '') +
        (this.castling.bQ ? 'q' : '') || '-';

      const epStr = this._hasLegalEnPassant()
        ? squareName(this.enPassant.row, this.enPassant.col)
        : '-';

      return `${rows} ${this.turn} ${castlingStr} ${epStr}`;
    }

    _buildSAN(move, allMovesBefore, piece, capturedPiece, givesCheck, isCheckmate) {
      if (move.castling === 'K') {
        return 'O-O' + (isCheckmate ? '#' : givesCheck ? '+' : '');
      }
      if (move.castling === 'Q') {
        return 'O-O-O' + (isCheckmate ? '#' : givesCheck ? '+' : '');
      }

      const dest = squareName(move.to.row, move.to.col);
      let san = '';

      if (piece.type === 'p') {
        if (capturedPiece || move.isEnPassant) {
          san += FILES[move.from.col] + 'x';
        }
        san += dest;
        if (move.promotion) {
          san += '=' + move.promotion.toUpperCase();
        }
      } else {
        san += piece.type.toUpperCase();

        // Disambiguation among other identical pieces that can reach the same square
        const sameTarget = allMovesBefore.filter((m) => {
          if (m.from.row === move.from.row && m.from.col === move.from.col) return false;
          if (m.to.row !== move.to.row || m.to.col !== move.to.col) return false;
          const p = this.board[m.from.row][m.from.col];
          return p && p.type === piece.type && p.color === piece.color;
        });

        if (sameTarget.length > 0) {
          const sameFile = sameTarget.some((m) => m.from.col === move.from.col);
          const sameRank = sameTarget.some((m) => m.from.row === move.from.row);
          if (!sameFile) {
            san += FILES[move.from.col];
          } else if (!sameRank) {
            san += RANKS[move.from.row];
          } else {
            san += FILES[move.from.col] + RANKS[move.from.row];
          }
        }

        if (capturedPiece) {
          san += 'x';
        }
        san += dest;
      }

      if (isCheckmate) san += '#';
      else if (givesCheck) san += '+';
      return san;
    }

    makeMove(fromRow, fromCol, toRow, toCol, promotionChoice = null) {
      if (this.status !== 'playing') return { ok: false, reason: 'game_over' };

      const legalMoves = this.getLegalMovesForSquare(fromRow, fromCol);
      const matching = legalMoves.filter((m) => m.to.row === toRow && m.to.col === toCol);
      if (matching.length === 0) return { ok: false, reason: 'illegal' };

      let chosen = null;
      if (matching.some((m) => m.promotion)) {
        if (!promotionChoice) {
          return { ok: false, reason: 'needs_promotion' };
        }
        chosen = matching.find((m) => m.promotion === promotionChoice);
        if (!chosen) return { ok: false, reason: 'invalid_promotion' };
      } else {
        chosen = matching[0];
      }

      const allMovesBefore = this.getAllLegalMoves(this.turn);
      const movingPiece = { ...this.board[fromRow][fromCol] };
      const capturedPiece = chosen.isEnPassant
        ? { ...this.board[fromRow][toCol] }
        : this.board[toRow][toCol]
          ? { ...this.board[toRow][toCol] }
          : null;

      // Save full snapshot for exact undo
      this.history.push({
        board: cloneBoard(this.board),
        turn: this.turn,
        castling: { ...this.castling },
        enPassant: this.enPassant ? { ...this.enPassant } : null,
        halfmoveClock: this.halfmoveClock,
        fullmoveNumber: this.fullmoveNumber,
        capturedBy: {
          w: this.capturedBy.w.map((p) => ({ ...p })),
          b: this.capturedBy.b.map((p) => ({ ...p }))
        },
        status: this.status,
        winner: this.winner,
        positionKeyAdded: null
      });

      // Compute SAN before mutating board for disambiguation
      // Apply board move
      this.board[fromRow][fromCol] = null;
      this.board[toRow][toCol] = chosen.promotion
        ? { color: movingPiece.color, type: chosen.promotion }
        : { ...movingPiece };

      if (chosen.isEnPassant) {
        this.board[fromRow][toCol] = null;
      }

      if (chosen.castling) {
        const homeRow = fromRow;
        const rookFromCol = chosen.castling === 'K' ? 7 : 0;
        const rookToCol = chosen.castling === 'K' ? 5 : 3;
        const rook = this.board[homeRow][rookFromCol];
        this.board[homeRow][rookFromCol] = null;
        this.board[homeRow][rookToCol] = rook;
      }

      if (capturedPiece) {
        this.capturedBy[movingPiece.color].push(capturedPiece);
      }

      // Update castling rights
      if (movingPiece.type === 'k') {
        if (movingPiece.color === 'w') {
          this.castling.wK = false;
          this.castling.wQ = false;
        } else {
          this.castling.bK = false;
          this.castling.bQ = false;
        }
      }
      if (movingPiece.type === 'r') {
        if (fromRow === 7 && fromCol === 0) this.castling.wQ = false;
        if (fromRow === 7 && fromCol === 7) this.castling.wK = false;
        if (fromRow === 0 && fromCol === 0) this.castling.bQ = false;
        if (fromRow === 0 && fromCol === 7) this.castling.bK = false;
      }
      if (capturedPiece && !chosen.isEnPassant) {
        if (toRow === 7 && toCol === 0) this.castling.wQ = false;
        if (toRow === 7 && toCol === 7) this.castling.wK = false;
        if (toRow === 0 && toCol === 0) this.castling.bQ = false;
        if (toRow === 0 && toCol === 7) this.castling.bK = false;
      }

      // Update en passant square
      if (chosen.isDoublePawnPush) {
        this.enPassant = { row: (fromRow + toRow) / 2, col: toCol };
      } else {
        this.enPassant = null;
      }

      // Update halfmove & fullmove clocks
      if (movingPiece.type === 'p' || capturedPiece) {
        this.halfmoveClock = 0;
      } else {
        this.halfmoveClock += 1;
      }

      if (this.turn === 'b') {
        this.fullmoveNumber += 1;
      }

      // Switch turn
      this.turn = opponentOf(this.turn);

      // Repetition tracking
      const posKey = this._getPositionKey();
      const prevCount = this.positionCounts.get(posKey) || 0;
      this.positionCounts.set(posKey, prevCount + 1);
      this.history[this.history.length - 1].positionKeyAdded = posKey;

      // Update game status
      this._updateGameStatus();

      const givesCheck = this.isInCheck(this.turn);
      const isCheckmate = this.status === 'checkmate';

      // Build SAN using pre-move board snapshot for disambiguation
      const lastSnapshot = this.history[this.history.length - 1];
      const currentBoard = this.board;
      this.board = lastSnapshot.board;
      const san = this._buildSAN(chosen, allMovesBefore, movingPiece, capturedPiece, givesCheck, isCheckmate);
      this.board = currentBoard;

      const moveRecord = {
        from: { row: fromRow, col: fromCol },
        to: { row: toRow, col: toCol },
        color: movingPiece.color,
        piece: movingPiece.type,
        captured: capturedPiece ? capturedPiece.type : null,
        promotion: chosen.promotion || null,
        castling: chosen.castling || null,
        isEnPassant: Boolean(chosen.isEnPassant),
        check: givesCheck,
        checkmate: isCheckmate,
        san
      };
      this.moveList.push(moveRecord);

      return { ok: true, move: moveRecord };
    }

    _isInsufficientMaterial() {
      const pieces = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (p && p.type !== 'k') {
            pieces.push({ color: p.color, type: p.type, squareColor: (r + c) % 2 });
          }
        }
      }

      if (pieces.length === 0) return true; // K vs K
      if (pieces.length === 1) {
        return pieces[0].type === 'b' || pieces[0].type === 'n'; // K+B vs K or K+N vs K
      }
      if (pieces.length === 2) {
        // K+B vs K+B on same color squares
        if (
          pieces[0].type === 'b' &&
          pieces[1].type === 'b' &&
          pieces[0].color !== pieces[1].color &&
          pieces[0].squareColor === pieces[1].squareColor
        ) {
          return true;
        }
      }
      return false;
    }

    _updateGameStatus() {
      const legalMoves = this.getAllLegalMoves(this.turn);
      if (legalMoves.length === 0) {
        if (this.isInCheck(this.turn)) {
          this.status = 'checkmate';
          this.winner = opponentOf(this.turn);
        } else {
          this.status = 'stalemate';
          this.winner = null;
        }
        return;
      }

      if (this.halfmoveClock >= 100) {
        this.status = 'draw_fifty';
        this.winner = null;
        return;
      }

      const key = this._getPositionKey();
      if ((this.positionCounts.get(key) || 0) >= 3) {
        this.status = 'draw_threefold';
        this.winner = null;
        return;
      }

      if (this._isInsufficientMaterial()) {
        this.status = 'draw_insufficient';
        this.winner = null;
        return;
      }

      this.status = 'playing';
      this.winner = null;
    }

    undo() {
      if (this.history.length === 0) return false;
      const snap = this.history.pop();

      if (snap.positionKeyAdded) {
        const count = this.positionCounts.get(snap.positionKeyAdded) || 0;
        if (count <= 1) {
          this.positionCounts.delete(snap.positionKeyAdded);
        } else {
          this.positionCounts.set(snap.positionKeyAdded, count - 1);
        }
      }

      this.board = snap.board;
      this.turn = snap.turn;
      this.castling = snap.castling;
      this.enPassant = snap.enPassant;
      this.halfmoveClock = snap.halfmoveClock;
      this.fullmoveNumber = snap.fullmoveNumber;
      this.capturedBy = snap.capturedBy;
      this.status = snap.status;
      this.winner = snap.winner;
      this.moveList.pop();
      return true;
    }

    getMaterialScore() {
      let white = 0;
      let black = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = this.board[r][c];
          if (!p) continue;
          if (p.color === 'w') white += PIECE_VALUES[p.type];
          else black += PIECE_VALUES[p.type];
        }
      }
      return { white, black, diff: white - black };
    }
  }

  const exported = {
    ChessEngine,
    FILES,
    RANKS,
    PIECE_VALUES,
    squareName,
    parseSquare
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.ChessLib = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
