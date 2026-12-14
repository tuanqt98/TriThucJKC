"""Open generated keys in the service's private attachment directory."""

import os
import stat
from pathlib import Path


def create_blob(path: Path) -> int:
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
    return os.open(path, flags | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0), 0o600)


def open_blob(path: Path) -> int:
    if os.name != "nt":
        return os.open(path, os.O_RDONLY | os.O_NOFOLLOW)

    # The parent directory is writable only by the dedicated service account.
    # Windows has no O_NOFOLLOW. Reject reparse points before opening and check the opened file.
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode) or before.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise OSError("Not a regular private attachment")
    descriptor = os.open(path, os.O_RDONLY | os.O_BINARY)
    try:
        after = path.lstat()
        if (
            after.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
            or not os.path.samestat(before, os.fstat(descriptor))
            or not os.path.samestat(before, after)
        ):
            raise OSError("Private attachment changed while opening")
        return descriptor
    except BaseException:
        os.close(descriptor)
        raise
