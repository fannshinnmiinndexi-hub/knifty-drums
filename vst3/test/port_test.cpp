// Renders every take of the kit with the C++ engine, for comparing with the JS one (port_test.js).
// usage: port_test sr seed out.bin [piece.key=value ...]
// out.bin: for every piece, layer and take in order: the length (int32), then the samples (float32).
#include "../source/drums.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <chrono>
using namespace knifty;
int main (int argc, char** argv)
{
	if (argc < 4) { fprintf (stderr, "usage: port_test sr seed out.bin [piece.key=value ...]\n"); return 1; }
	Kit kit (atof (argv[1]), argv[2]);
	for (int a = 4; a < argc; a++) {
		std::string s (argv[a]);
		const size_t dot = s.find ('.'), eq = s.find ('=');
		const std::string piece = s.substr (0, dot), key = s.substr (dot + 1, eq - dot - 1);
		bool found = false;
		for (int p = 0; p < kNumPieces; p++) if (piece == kPieces[p].id)
			for (int i = 0; i < kPieces[p].numRows; i++) { const RowDef& row = kRows[kPieces[p].firstRow + i];
				if (key == row.key) { kit.params[p].*row.field = atof (s.substr (eq + 1).c_str ()); found = true; } }
		if (!found) { fprintf (stderr, "no slider %s\n", argv[a]); return 1; }
	}
	FILE* f = fopen (argv[3], "wb");
	const auto t0 = std::chrono::steady_clock::now ();
	for (int p = 0; p < kNumPieces; p++) {
		const std::vector<Take> takes = kit.renderPiece (p);
		for (const Take& t : takes) { const int32_t n = (int32_t)t.x.size (); fwrite (&n, 4, 1, f); fwrite (t.x.data (), 4, n, f); }
	}
	fclose (f);
	fprintf (stderr, "c++ rendered the kit in %.2f s\n", std::chrono::duration<double> (std::chrono::steady_clock::now () - t0).count ());
	return 0;
}
