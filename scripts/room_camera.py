"""Recover the rotating floor-plan camera from the project's shot and landmark data.
Run from the repository root with uv run --with opencv-python-headless --with scipy scripts/room_camera.py.
"""

import numpy as np, cv2, json
from scipy.optimize import least_squares

shots = json.load(open("data/shots.json"))["shots"]
a = json.load(open("data/anchors.json"))
keys = [
    "haus-c",
    "wohnen",
    "essen",
    "kueche",
    "bad",
    "schlafen",
    "terrasse",
    "dachgarten",
]


def cam(i):
    s = shots[i - 1]
    c = np.array(s["pos"])
    d = np.array(s["look"]) - c
    d /= np.linalg.norm(d)
    x = np.cross(d, [0, 0, 1])
    x /= np.linalg.norm(x)
    y = np.cross(d, x)
    R = np.array([x, y, d])
    K = np.array(
        [[s["lens"] / 36, 0, 0.5], [0, s["lens"] / 36 * 16 / 9, 0.5], [0, 0, 1]]
    )
    return K @ R @ np.column_stack((np.eye(3), -c))


def obs(k, i):
    return np.array([a[k][r][i][:2] for r in keys])


# Triangulate common points from two known views.
P, Q = cam(5), cam(6)
A, B = obs("05_06", 0), obs("06_07", 0)
X = cv2.triangulatePoints(P, Q, A.T, B.T)
X = (X / X[3]).T


def project(p, x):
    y = x @ p.T
    return y[:, :2] / y[:, 2:]


def solve(t, guess):
    k = "04_05" if t < 12.6136 else "05_06" if t < 15 else "06_07"
    start = {"04_05": 9.5455, "05_06": 12.6136, "06_07": 15}[k]
    points = obs(k, min(len(a[k]["wohnen"]) - 1, round((t - start) * 60)))
    mask = np.any(points != 0, axis=1)

    def matrix(p):
        rot = cv2.Rodrigues(p[:3])[0]
        return np.array([[p[6], 0, 480], [0, p[6], 270], [0, 0, 1]]) @ np.column_stack(
            [rot, p[3:6]]
        )

    def err(p):
        return (project(matrix(p), X[mask]) - points[mask] * [960, 540]).flatten()

    fit = least_squares(err, guess, max_nfev=50)
    return matrix(fit.x), fit.x, round(np.linalg.norm(fit.fun), 2), mask.sum()


def series():
    K = np.array([[960 * 40 / 36, 0, 480], [0, 540 * 16 / 9 * 40 / 36, 270], [0, 0, 1]])
    R = np.linalg.inv(K) @ np.diag([960, 540, 1]) @ Q
    init = np.r_[cv2.Rodrigues(R[:, :3])[0][:, 0], R[:, 3], K[0, 0]]
    out = {}
    # Start at shot 06 and track in both directions to avoid ambiguous poses.
    for seq in [range(900, 731, -1), range(900, 1141)]:
        guess = init
        for i in seq:
            M, guess, e, n = solve(i / 60, guess)
            if i % 30 == 0:
                print(i, e, n, guess[-1].round(2))
            out[i] = M
    return out


if __name__ == "__main__":
    cameras = series()
    # Store normalized projection matrices, translated near the apartment to reduce roundoff.
    base = np.array([32, -18, 10])
    mat = []
    for f in range(732, 1141, 2):
        m = cameras[f].copy()
        m[:, 3] += m[:, :3] @ base
        m /= m[2, 3]
        mat.append(m.round(7).ravel().tolist())
    json.dump(
        dict(start=732, step=2, base=base.tolist(), frames=mat),
        open("data/room-camera.json", "w"),
        separators=(",", ":"),
    )
