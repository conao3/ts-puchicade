{
  description = "puchicade: bite-sized browser arcade games";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    flake-parts.url = "github:hercules-ci/flake-parts";
    treefmt-nix = {
      url = "github:numtide/treefmt-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    inputs:
    inputs.flake-parts.lib.mkFlake { inherit inputs; } {
      systems = [
        "x86_64-linux"
        "aarch64-darwin"
      ];
      imports = [ inputs.treefmt-nix.flakeModule ];

      perSystem =
        { pkgs, ... }:
        let
          inherit (pkgs) lib;
          nodejs = pkgs.nodejs_26;
          pnpm = pkgs.pnpm.override { nodejs-slim = pkgs.nodejs-slim_26; };

          vp = pkgs.writeShellApplication {
            name = "vp";
            runtimeInputs = [
              nodejs
              pnpm
            ];
            text = ''
              workspace_root="$PWD"
              while [[ "$workspace_root" != / && ! -f "$workspace_root/pnpm-workspace.yaml" ]]; do
                workspace_root="$(dirname "$workspace_root")"
              done
              if [[ ! -f "$workspace_root/pnpm-workspace.yaml" ]]; then
                printf '%s\n' "vp must run inside the puchicade workspace" >&2
                exit 1
              fi

              if [[ "''${1:-}" == install ]]; then
                shift
                exec pnpm install "$@"
              fi

              vp_cli="$workspace_root/node_modules/vite-plus/bin/vp"
              if [[ ! -f "$vp_cli" ]]; then
                printf '%s\n' "The local Vite+ CLI is missing; run 'vp install' first" >&2
                exit 1
              fi

              # The glibc build of tsrs does not start on NixOS, so use the static one.
              for arch in x64 arm64; do
                tsrs="$workspace_root/node_modules/.pnpm/node_modules/@tsrs/linux-$arch-musl/tsrs"
                if [[ -z "''${TSRS_BINARY:-}" && -f "$tsrs" ]]; then
                  export TSRS_BINARY="$tsrs"
                fi
              done

              export PATH="$workspace_root/node_modules/.bin:$PATH"
              exec node "$vp_cli" "$@"
            '';
          };

          src = lib.fileset.toSource {
            root = ./.;
            fileset = lib.fileset.unions [
              ./index.html
              ./package.json
              ./pnpm-lock.yaml
              ./pnpm-workspace.yaml
              ./public
              ./scripts
              ./src
              ./tsconfig.json
              ./vite.config.ts
            ];
          };
        in
        {
          treefmt = {
            projectRootFile = "flake.nix";
            programs.nixfmt.enable = true;
          };

          devShells.default = pkgs.mkShell {
            packages = [
              nodejs
              pnpm
              vp
              pkgs.gh
              pkgs.resvg
              pkgs.imagemagick
            ]
            ++ lib.optionals pkgs.stdenv.hostPlatform.isLinux [ pkgs.chromium ];
            # scripts/build-assets.ts draws the cards with these fonts only.
            PUCHICADE_FONTS = "${pkgs.noto-fonts-cjk-sans-static}/share/fonts";
          };

          packages.default = pkgs.stdenvNoCC.mkDerivation (final: {
            pname = "puchicade";
            version = "0.1.0";
            inherit src;

            nativeBuildInputs = [
              nodejs
              pnpm
              pkgs.pnpmConfigHook
              pkgs.makeWrapper
            ];

            pnpmDeps = pkgs.fetchPnpmDeps {
              inherit (final) pname version;
              src = lib.fileset.toSource {
                root = ./.;
                fileset = lib.fileset.unions [
                  ./package.json
                  ./pnpm-lock.yaml
                  ./pnpm-workspace.yaml
                ];
              };
              inherit pnpm;
              fetcherVersion = 5;
              hash = "sha256-T3lLKkO1lchXHDakL7bxp3mAgjfs76Xeqbxf57WBvH4=";
            };

            buildPhase = ''
              runHook preBuild
              pnpm run build
              runHook postBuild
            '';

            installPhase = ''
              runHook preInstall
              mkdir -p "$out/share/puchicade/games" "$out/bin"
              cp -r dist/. "$out/share/puchicade/games/"
              makeWrapper ${lib.getExe pkgs.python3} "$out/bin/puchicade" \
                --add-flags "-m http.server 4173 --bind 127.0.0.1 --directory $out/share/puchicade"
              runHook postInstall
            '';

            meta = {
              description = "Bite-sized browser arcade games playable in one second";
              homepage = "https://s.conao3.com/games/";
              license = lib.licenses.asl20;
              mainProgram = "puchicade";
            };
          });
        };
    };
}
